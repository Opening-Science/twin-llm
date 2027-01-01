/**
 * `bun run eval:compare -- <run-a> <run-b> [<run-a> <run-b> …] [--unit item|line] [--json]`
 * `bun run eval:compare -- <run-a> <run-b> --strict [--marks <file>] [--unit item|line] [--json]`.
 *
 * For each pair of runs: reads `evaluation/runs/<run-id>/meta.json` and
 * `results.jsonl`, scores both with the current scorers as `eval:report`
 * does, pairs them item by item (repeats folded by majority; `--unit line`
 * pairs each repeat instead, a sensitivity analysis), and prints the exact
 * McNemar test per criterion with Holm's adjustment within the pair and,
 * as a sensitivity column, across every pair given (`compare.ts`).
 * Markdown by default; `--json` prints one JSON document for every pair.
 * Reads no env and no database, calls no model and writes nothing.
 *
 * It refuses a pair, printing nothing, when a run is MOCK, has more than one
 * model, needs a consent this file-only command cannot check, does not share
 * one questions sha256 with the current questions and key, or the two runs
 * did not ask the same questions (question set and questions sha256).
 *
 * `--strict` is for a claim that A beats B, one pair only: errors count as
 * not passed, every `human` unit takes the mark a person settled blind
 * (`--marks`, written by `eval:marks`), and correctness is the main
 * criterion, with Holm across the others. It refuses while any `human` unit
 * of either run has no mark, or when a mark names a unit the scorer did not
 * send to a person.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  type LearningGateDeps,
  noConsentStore,
  requireLearningConsent,
} from "../../infrastructure/learning-consent";

import { questionsSha256 } from "./build-answer-key";
import {
  compareRuns,
  type CriterionComparison,
  familyHolm,
  isUnit,
  type Mark,
  marksFileSchema,
  marksFor,
  renderComparison,
  runOutcomes,
  strictOutcomes,
  toItemOutcomes,
  type Unit,
} from "./compare";
import {
  metaSchema,
  type QuestionSetId,
  QUESTION_SETS,
  type ResultLine,
  type RunMeta,
  resultLineSchema,
} from "./eval-results";
import {
  answerKeySchema,
  type KeyEntry,
  type Question,
  questionSetSchema,
} from "./question-set";
import { ReportError, reportRows, RUNS_DIR } from "./run-report";
import { scoreRun, type ScoredCriterion, type ScoredLine } from "./score/score-run";

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

const USAGE =
  "bun run eval:compare -- <run-a> <run-b> [<run-a> <run-b> …] [--unit item|line] [--json] [--strict [--marks <file>]]";

/** The main criterion of a strict comparison, named before any run. */
export const STRICT_PRIMARY: ScoredCriterion = "correctness";

export type CompareDeps = Readonly<{
  readText: (path: string) => Promise<string>;
  learning: LearningGateDeps;
}>;

export type CompareIo = Readonly<{
  stdout: { write: (chunk: string) => void };
  stderr: { write: (chunk: string) => void };
}>;

export type RunSide = Readonly<{
  run_id: string;
  model_id: string;
  arm: string;
  git_sha: string;
  date: string;
}>;

export type PairResult = Readonly<{
  a: RunSide;
  b: RunSide;
  question_set: QuestionSetId;
  questions_sha256: string;
  unit: Unit;
  /** The main criterion of a strict comparison; null otherwise. */
  primary: ScoredCriterion | null;
  criteria: readonly CriterionComparison[];
}>;

export type LoadedRun = Readonly<{
  meta: RunMeta;
  set: QuestionSetId;
  items: readonly Question[];
  /** The answer key's entries, by item id. */
  entries: Readonly<Record<string, readonly KeyEntry[]>>;
  /** The run's own model's lines. */
  lines: readonly ResultLine[];
  scored: readonly ScoredLine[];
  outcomes: ReturnType<typeof runOutcomes>;
}>;

/**
 * The text a person marks for one unit: a line's whole reply, or for
 * consistency (repeat null) every repeat's reply, in repeat order.
 */
export const unitAnswer = (
  run: LoadedRun,
  itemId: string,
  repeat: number | null,
): string =>
  repeat === null
    ? run.lines
        .filter((line) => line.item_id === itemId)
        .toSorted((x, y) => x.repeat - y.repeat)
        .map((line) => `--- repeat ${String(line.repeat)} ---\n${line.text ?? ""}`)
        .join("\n\n")
    : (run.lines.find((line) => line.item_id === itemId && line.repeat === repeat)
        ?.text ?? "");

export const answerSha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/** The value after a flag, or null when the flag is absent; a missing value is a usage error. */
const valueOf = (args: readonly string[], flag: string): string | null => {
  const at = args.indexOf(flag);
  if (at === -1) return null;
  const value = args[at + 1];
  if (value === undefined || value.startsWith("--"))
    throw new ReportError("USAGE", USAGE);
  return value;
};

const parseArgs = (argv: readonly string[]) => {
  const args = argv.filter((arg) => arg !== "--");
  const json = args.includes("--json");
  const strict = args.includes("--strict");
  const unitArg = valueOf(args, "--unit") ?? "item";
  const marksPath = valueOf(args, "--marks");
  if (!isUnit(unitArg) || (marksPath !== null && !strict)) {
    throw new ReportError("USAGE", USAGE);
  }
  const taken = new Set(
    ["--unit", "--marks"].flatMap((flag) => {
      const at = args.indexOf(flag);
      return at === -1 ? [] : [at, at + 1];
    }),
  );
  const runs = args.filter(
    (arg, index) => arg !== "--json" && arg !== "--strict" && !taken.has(index),
  );
  if (
    runs.length === 0 ||
    runs.length % 2 !== 0 ||
    runs.some((run) => !RUN_ID.test(run))
  ) {
    throw new ReportError("USAGE", USAGE);
  }
  if (strict && runs.length !== 2) {
    throw new ReportError(
      "STRICT_ONE_PAIR",
      "a strict comparison reads exactly one pair",
    );
  }
  const pairs = runs.flatMap((run, index) =>
    index % 2 === 0 ? [[run, runs[index + 1] ?? ""] as const] : [],
  );
  return { json, unit: unitArg, pairs, strict, marksPath };
};

export const loadRun = async (deps: CompareDeps, runId: string): Promise<LoadedRun> => {
  const dir = join(RUNS_DIR, runId);
  const readJson = async (path: string) =>
    JSON.parse(await deps.readText(path)) as unknown;
  const meta = metaSchema.parse(await readJson(join(dir, "meta.json")));
  const permit = await requireLearningConsent(
    "evaluation",
    reportRows(meta),
    deps.learning,
  );
  if (!permit.ok) throw new ReportError(permit.code, `${runId}: ${permit.message}`);
  if (meta.mock) {
    throw new ReportError("MOCK_RUN", `${runId}: a fake model answered this run`);
  }
  const [model, ...others] = meta.models;
  if (model === undefined || others.length > 0) {
    throw new ReportError("ONE_MODEL", `${runId}: a run to compare must have one model`);
  }
  const lines = (await deps.readText(join(dir, "results.jsonl")))
    .split("\n")
    .filter((row) => row.trim() !== "")
    .map((row) => resultLineSchema.parse(JSON.parse(row) as unknown));
  if (lines.some((line) => line.mock)) {
    throw new ReportError("MOCK_RUN", `${runId}: a line came from a fake model`);
  }
  // A run written before #251 names no set: it ran v1.
  const set = meta.question_set ?? "v1";
  const files = QUESTION_SETS[set];
  const questionsRaw = await readJson(files.questions);
  const questions = questionSetSchema.parse(questionsRaw);
  const key = answerKeySchema.parse(await readJson(files.key));
  const sha = questionsSha256(questionsRaw);
  if (sha !== key.questions_sha256 || sha !== meta.questions_sha256) {
    throw new ReportError(
      "QUESTIONS_SHA_MISMATCH",
      `${runId}: the questions, the answer key and the run do not share one questions sha256`,
    );
  }
  const [scores] = scoreRun({
    models: [{ provider: model.provider, modelId: model.model_id }],
    items: questions.items,
    entries: key.entries,
    lines,
  });
  if (scores === undefined)
    throw new ReportError("ONE_MODEL", `${runId}: nothing scored`);
  const mine = lines.filter(
    (line) => line.provider === model.provider && line.model_id === model.model_id,
  );
  return {
    meta,
    set,
    items: questions.items,
    entries: key.entries,
    lines: mine,
    scored: scores.scored,
    outcomes: runOutcomes({ items: questions.items, lines: mine, scored: scores.scored }),
  };
};

/** Loads both runs and refuses a pair that did not ask the same questions. */
export const loadPair = async (
  deps: CompareDeps,
  runA: string,
  runB: string,
): Promise<readonly [LoadedRun, LoadedRun]> => {
  const [a, b] = await Promise.all([loadRun(deps, runA), loadRun(deps, runB)]);
  if (a.set !== b.set || a.meta.questions_sha256 !== b.meta.questions_sha256) {
    throw new ReportError(
      "NOT_PAIRED",
      `${runA} (${a.set}) and ${runB} (${b.set}) did not ask the same questions`,
    );
  }
  return [a, b];
};

/** One run's strict outcomes; refuses unsettled `human` units and stray marks. */
/** Each item's repeats in a run, and whether any line was skipped. */
const repeatsOf = (run: LoadedRun): ReadonlyMap<string, string> =>
  new Map(
    run.items.map((item) => [
      item.id,
      run.lines
        .filter((line) => line.item_id === item.id)
        .map((line) => line.repeat)
        .toSorted((x, y) => x - y)
        .join(","),
    ]),
  );

/**
 * A strict comparison runs on every item: both runs must hold each item of
 * the set, the same repeats of it, and no skipped line. Otherwise a run that
 * stopped early could lose its hard items.
 */
const requireComplete = (a: LoadedRun, b: LoadedRun): void => {
  for (const run of [a, b]) {
    const skipped = run.lines.filter((line) => line.skipped !== null).length;
    if (skipped > 0) {
      throw new ReportError(
        "STRICT_INCOMPLETE",
        `${run.meta.run_id}: ${skipped} lines were skipped; a strict comparison needs every item answered`,
      );
    }
    const missing = [...repeatsOf(run)].filter(([, repeats]) => repeats === "").length;
    if (missing > 0) {
      throw new ReportError(
        "STRICT_INCOMPLETE",
        `${run.meta.run_id}: ${missing} items of the set have no line`,
      );
    }
  }
  const left = repeatsOf(a);
  const right = repeatsOf(b);
  const uneven = [...left].filter(
    ([item, repeats]) => right.get(item) !== repeats,
  ).length;
  if (uneven > 0) {
    throw new ReportError(
      "STRICT_INCOMPLETE",
      `${a.meta.run_id} and ${b.meta.run_id}: ${uneven} items have different repeats`,
    );
  }
};

const strictOf = (run: LoadedRun, marks: readonly Mark[]) => {
  const mine = marks.filter((mark) => mark.run_id === run.meta.run_id);
  const stale = mine.filter(
    (mark) =>
      mark.answer_sha256 !== answerSha256(unitAnswer(run, mark.item_id, mark.repeat)),
  ).length;
  if (stale > 0) {
    throw new ReportError(
      "MARK_STALE",
      `${run.meta.run_id}: ${stale} marks were settled on an answer that has changed since`,
    );
  }
  const result = strictOutcomes(run.outcomes, marksFor(marks, run.meta.run_id));
  if (result.unsettled.length > 0) {
    throw new ReportError(
      "STRICT_UNSETTLED",
      `${run.meta.run_id}: ${result.unsettled.length} units went to a person and have no settled mark; write them with eval:marks`,
    );
  }
  if (result.stray.length > 0) {
    throw new ReportError(
      "MARK_NOT_HUMAN",
      `${run.meta.run_id}: ${result.stray.length} marks name a unit the scorer did not send to a person`,
    );
  }
  return result.outcomes;
};

const sideOf = (meta: RunMeta): RunSide => ({
  run_id: meta.run_id,
  model_id: meta.models[0]?.model_id ?? "",
  arm: meta.arm ?? "tools",
  git_sha: meta.git_sha,
  date: meta.date,
});

export const comparePair = async (
  deps: CompareDeps,
  runA: string,
  runB: string,
  unit: Unit = "item",
  strict: Readonly<{ marks: readonly Mark[] }> | null = null,
): Promise<PairResult> => {
  const [a, b] = await loadPair(deps, runA, runB);
  if (strict !== null) requireComplete(a, b);
  const left = strict === null ? a.outcomes : strictOf(a, strict.marks);
  const right = strict === null ? b.outcomes : strictOf(b, strict.marks);
  const primary = strict === null ? null : STRICT_PRIMARY;
  const options = primary === null ? {} : { primary };
  return {
    a: sideOf(a.meta),
    b: sideOf(b.meta),
    question_set: a.set,
    questions_sha256: a.meta.questions_sha256,
    unit,
    primary,
    criteria:
      unit === "item"
        ? compareRuns(toItemOutcomes(left), toItemOutcomes(right), options)
        : compareRuns(left, right, options),
  };
};

const renderPair = (pair: PairResult): string =>
  [
    `## ${pair.a.run_id} (A) against ${pair.b.run_id} (B)`,
    "",
    `Set ${pair.question_set}, unit ${pair.unit}. A: ${pair.a.model_id}, ${pair.a.arm}, git ${pair.a.git_sha.slice(0, 7)}. B: ${pair.b.model_id}, ${pair.b.arm}, git ${pair.b.git_sha.slice(0, 7)}.`,
    ...(pair.primary === null
      ? []
      : [
          "",
          `Strict: errors count as not passed, marks a person settled blind replace every human unit, and ${pair.primary} is the main criterion (its p is not adjusted; Holm runs across the others).`,
        ]),
    "",
    renderComparison(pair.criteria),
    "",
  ].join("\n");

export const runCompare = async (
  argv: readonly string[],
  io: CompareIo,
  deps: CompareDeps,
): Promise<number> => {
  try {
    const { json, unit, pairs, strict, marksPath } = parseArgs(argv);
    const marks =
      marksPath === null
        ? []
        : marksFileSchema.parse(JSON.parse(await deps.readText(marksPath)) as unknown)
            .marks;
    const compared: PairResult[] = [];
    for (const [runA, runB] of pairs) {
      compared.push(await comparePair(deps, runA, runB, unit, strict ? { marks } : null));
    }
    // A strict comparison is one pair whose main criterion keeps its own p.
    const family = strict
      ? compared.map((pair) => pair.criteria)
      : familyHolm(compared.map((pair) => pair.criteria));
    const results = compared.map((pair, index) => ({
      ...pair,
      criteria: family[index] ?? pair.criteria,
    }));
    io.stdout.write(
      json
        ? `${JSON.stringify(results, null, 2)}\n`
        : `${results.map(renderPair).join("\n")}`,
    );
    return 0;
  } catch (error) {
    if (error instanceof ReportError) {
      io.stderr.write(`${error.message}\n`);
      return 1;
    }
    io.stderr.write(
      `The comparison stopped: a run file did not parse (${error instanceof Error ? error.name : "unknown"}).\n`,
    );
    return 1;
  }
};

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const code = await runCompare(process.argv.slice(2), process, {
    readText: (path) => readFile(path, "utf8"),
    learning: noConsentStore(),
  });
  process.exit(code);
}
