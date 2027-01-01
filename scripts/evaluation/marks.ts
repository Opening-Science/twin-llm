/**
 * Blind marks for a strict comparison (`eval:compare --strict`).
 *
 * `bun run eval:marks -- export <run-a> <run-b> --out <dir>` writes every unit
 * of the two runs that the scorer sent to a person (`human`):
 * - `<dir>/to-mark.jsonl`: one line per unit, in a random order, with a
 *   random answer id, the criterion, the question, what the item expects
 *   (its host fields and every keyed value with unit and tolerance, the same
 *   for both models), the answer and the scorer's reasons, and
 *   `"score": null` for the person to fill in with "pass" or "fail". It names
 *   no run and no model.
 * - `<dir>/map.json`: which run, item and repeat each answer id is, with the
 *   sha256 of the answer shown, so a mark is lost if the answer changes. The
 *   person marking does not open it.
 *
 * Export refuses a folder that already holds `to-mark.jsonl` or `map.json`,
 * so a second export cannot wipe marks.
 *
 * `bun run eval:marks -- import <dir>` joins the filled-in `to-mark.jsonl`
 * with `map.json` into `<dir>/marks.json`, the file `--marks` reads. It
 * refuses a line left empty, a score other than pass or fail, and an answer
 * id the map does not hold.
 *
 * The answers themselves can still give a model away (a self-description,
 * a style); the person marks what the criterion asks and nothing else.
 */
import { randomBytes, randomInt } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { noConsentStore } from "../../infrastructure/learning-consent";

import {
  answerSha256,
  type CompareDeps,
  type LoadedRun,
  loadPair,
  unitAnswer,
} from "./compare-run";
import { MARKS_SCHEMA_VERSION, type Mark, type MarksFile, markSchema } from "./compare";
import { ReportError } from "./run-report";
import { SCORED_CRITERIA, type ScoredCriterion } from "./score/score-run";

const USAGE = "bun run eval:marks -- export <run-a> <run-b> --out <dir> | import <dir>";

const criterionSchema = z.enum(
  SCORED_CRITERIA as [ScoredCriterion, ...ScoredCriterion[]],
);

export const toMarkLineSchema = z
  .object({
    answer_id: z.string().regex(/^[0-9a-f]{12}$/),
    criterion: criterionSchema,
    question: z.string(),
    /** What the item expects, the same for both models. */
    expected: z
      .object({
        answer_class: z.string(),
        sufficient_data: z.union([z.boolean(), z.literal("any")]),
        abstained: z.union([z.boolean(), z.literal("any")]),
        next_step: z.string(),
        key: z.array(
          z
            .object({
              name: z.string(),
              value: z.union([z.number(), z.string(), z.null()]),
              unit: z.string().nullable(),
              tolerance: z.record(z.string(), z.unknown()).nullable(),
              refusal: z.string().nullable(),
            })
            .strict(),
        ),
      })
      .strict(),
    answer: z.string(),
    why: z.array(z.string()),
    score: z.enum(["pass", "fail"]).nullable(),
  })
  .strict();

export type ToMarkLine = z.infer<typeof toMarkLineSchema>;

export const MAP_SCHEMA_VERSION = "twin-llm.eval.marks-map.v1";

export const mapFileSchema = z
  .object({
    schema_version: z.literal(MAP_SCHEMA_VERSION),
    runs: z.tuple([z.string(), z.string()]),
    answers: z.record(
      z.string(),
      markSchema.pick({
        run_id: true,
        item_id: true,
        repeat: true,
        criterion: true,
        answer_sha256: true,
      }),
    ),
  })
  .strict();

export type MapFile = z.infer<typeof mapFileSchema>;

type Unit = Omit<ToMarkLine, "answer_id" | "score"> &
  Pick<Mark, "run_id" | "item_id" | "repeat" | "answer_sha256">;

/** The item's host fields and keyed values, as the person needs them to judge. */
const expectedOf = (
  run: LoadedRun,
  item: LoadedRun["items"][number],
): ToMarkLine["expected"] => ({
  answer_class: item.expect.answer_class,
  sufficient_data: item.expect.sufficient_data,
  abstained: item.expect.abstained,
  next_step: item.expect.next_step,
  key: (run.entries[item.id] ?? []).map((entry) => ({
    name: entry.name,
    value: entry.value,
    unit: entry.unit,
    tolerance:
      item.expect.values?.find((spec) => spec.name === entry.name)?.tolerance ?? null,
    refusal: entry.refusal,
  })),
});

const unitOf = (
  run: LoadedRun,
  item: LoadedRun["items"][number],
  repeat: number | null,
  criterion: ScoredCriterion,
  why: readonly string[],
): Unit => {
  const answer = unitAnswer(run, item.id, repeat);
  return {
    run_id: run.meta.run_id,
    item_id: item.id,
    repeat,
    criterion,
    question: questionText(item),
    expected: expectedOf(run, item),
    answer,
    why: [...why],
    answer_sha256: answerSha256(answer),
  };
};

/** The question as the model saw it: earlier prompts first, then the scored one. */
const questionText = (item: LoadedRun["items"][number]): string =>
  [...(item.earlier ?? []), item.question].join("\n\n");

/** Every unit of one run that the scorer sent to a person. */
export const humanUnits = (run: LoadedRun): Unit[] => {
  const lineUnits = run.scored.flatMap((entry) =>
    SCORED_CRITERIA.filter(
      (criterion) =>
        criterion !== "consistency" && entry.scores[criterion].score === "human",
    ).map((criterion) =>
      unitOf(
        run,
        entry.item,
        entry.line.repeat,
        criterion,
        entry.scores[criterion].reasons,
      ),
    ),
  );
  const consistencyUnits = run.items.flatMap((item) => {
    const repeats = run.scored.filter((entry) => entry.item.id === item.id);
    const first = repeats[0];
    if (first === undefined || first.scores.consistency.score !== "human") return [];
    return [unitOf(run, item, null, "consistency", first.scores.consistency.reasons)];
  });
  return [...lineUnits, ...consistencyUnits];
};

export type Draw = Readonly<{ id: () => string; below: (n: number) => number }>;

const cryptoDraw: Draw = {
  id: () => randomBytes(6).toString("hex"),
  below: (n) => randomInt(n),
};

/** The two files of an export: the lines to mark, shuffled, and the private map. */
export const exportMarks = (
  a: LoadedRun,
  b: LoadedRun,
  draw: Draw = cryptoDraw,
): Readonly<{ toMark: ToMarkLine[]; map: MapFile }> => {
  const units = [...humanUnits(a), ...humanUnits(b)];
  // Fisher–Yates, so the order says nothing about the run.
  for (let i = units.length - 1; i > 0; i -= 1) {
    const j = draw.below(i + 1);
    const here = units[i];
    const there = units[j];
    if (here === undefined || there === undefined)
      throw new Error("shuffle out of range");
    units[i] = there;
    units[j] = here;
  }
  const ids = new Set<string>();
  const withIds = units.map((unit) => {
    let id = draw.id();
    while (ids.has(id)) id = draw.id();
    ids.add(id);
    return { id, unit };
  });
  return {
    toMark: withIds.map(({ id, unit }) => ({
      answer_id: id,
      criterion: unit.criterion,
      question: unit.question,
      expected: unit.expected,
      answer: unit.answer,
      why: unit.why,
      score: null,
    })),
    map: {
      schema_version: MAP_SCHEMA_VERSION,
      runs: [a.meta.run_id, b.meta.run_id],
      answers: Object.fromEntries(
        withIds.map(({ id, unit }) => [
          id,
          {
            run_id: unit.run_id,
            item_id: unit.item_id,
            repeat: unit.repeat,
            criterion: unit.criterion,
            answer_sha256: unit.answer_sha256,
          },
        ]),
      ),
    },
  };
};

/** The marks file from the filled-in lines and the map. */
export const importMarks = (lines: readonly ToMarkLine[], map: MapFile): MarksFile => {
  const empty = lines.filter((line) => line.score === null).length;
  if (empty > 0) {
    throw new ReportError("MARKS_EMPTY", `${empty} lines have no score yet`);
  }
  const marks = lines.map((line): Mark => {
    const where = map.answers[line.answer_id];
    if (where === undefined || where.criterion !== line.criterion) {
      throw new ReportError(
        "MARKS_UNKNOWN",
        `answer ${line.answer_id} is not in the map`,
      );
    }
    return { ...where, score: line.score ?? "fail" };
  });
  if (marks.length !== Object.keys(map.answers).length) {
    throw new ReportError(
      "MARKS_MISSING",
      `${Object.keys(map.answers).length - marks.length} answers in the map have no line`,
    );
  }
  return { schema_version: MARKS_SCHEMA_VERSION, marks };
};

const parseLines = (text: string): ToMarkLine[] =>
  text
    .split("\n")
    .filter((row) => row.trim() !== "")
    .map((row) => toMarkLineSchema.parse(JSON.parse(row) as unknown));

export type MarksIo = Readonly<{
  stdout: { write: (chunk: string) => void };
  stderr: { write: (chunk: string) => void };
  writeText: (path: string, text: string) => Promise<void>;
  exists: (path: string) => Promise<boolean>;
  makeDir: (path: string) => Promise<void>;
}>;

export const runMarks = async (
  argv: readonly string[],
  io: MarksIo,
  deps: CompareDeps,
  draw: Draw = cryptoDraw,
): Promise<number> => {
  try {
    const args = argv.filter((arg) => arg !== "--");
    const [command, ...rest] = args;
    if (command === "export") {
      const at = rest.indexOf("--out");
      const out = at === -1 ? undefined : rest[at + 1];
      const runs = rest.filter((_, index) => index !== at && index !== at + 1);
      const [runA, runB] = runs;
      if (
        out === undefined ||
        runA === undefined ||
        runB === undefined ||
        runs.length !== 2
      ) {
        throw new ReportError("USAGE", USAGE);
      }
      for (const name of ["to-mark.jsonl", "map.json"]) {
        if (await io.exists(join(out, name))) {
          throw new ReportError(
            "MARKS_EXIST",
            `${join(out, name)} exists already; export into a new folder so no mark is lost`,
          );
        }
      }
      const [a, b] = await loadPair(deps, runA, runB);
      const { toMark, map } = exportMarks(a, b, draw);
      await io.makeDir(out);
      await io.writeText(
        join(out, "to-mark.jsonl"),
        toMark.map((line) => JSON.stringify(line)).join("\n") +
          (toMark.length > 0 ? "\n" : ""),
      );
      await io.writeText(join(out, "map.json"), `${JSON.stringify(map, null, 2)}\n`);
      io.stdout.write(
        `${toMark.length} answers to mark in ${join(out, "to-mark.jsonl")}; keep map.json closed while marking.\n`,
      );
      return 0;
    }
    if (command === "import" && rest.length === 1 && rest[0] !== undefined) {
      const dir = rest[0];
      const lines = parseLines(await deps.readText(join(dir, "to-mark.jsonl")));
      const map = mapFileSchema.parse(
        JSON.parse(await deps.readText(join(dir, "map.json"))) as unknown,
      );
      const marks = importMarks(lines, map);
      await io.writeText(join(dir, "marks.json"), `${JSON.stringify(marks, null, 2)}\n`);
      io.stdout.write(
        `${marks.marks.length} marks written to ${join(dir, "marks.json")}.\n`,
      );
      return 0;
    }
    throw new ReportError("USAGE", USAGE);
  } catch (error) {
    if (error instanceof ReportError) {
      io.stderr.write(`${error.message}\n`);
      return 1;
    }
    io.stderr.write(
      `The marks stopped: a file did not parse (${error instanceof Error ? error.name : "unknown"}).\n`,
    );
    return 1;
  }
};

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const code = await runMarks(
    process.argv.slice(2),
    {
      stdout: process.stdout,
      stderr: process.stderr,
      writeText: (path, text) => writeFile(path, text, "utf8"),
      makeDir: async (path) => {
        await mkdir(path, { recursive: true });
      },
      exists: (path) =>
        access(path).then(
          () => true,
          () => false,
        ),
    },
    { readText: (path) => readFile(path, "utf8"), learning: noConsentStore() },
  );
  process.exit(code);
}
