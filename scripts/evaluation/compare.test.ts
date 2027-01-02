import { describe, expect, test } from "bun:test";

import { noConsentStore } from "../../infrastructure/learning-consent";

import {
  compareRuns,
  exactMcNemarP,
  markKey,
  marksFor,
  strictOutcomes,
  familyHolm,
  holm,
  itemOutcome,
  renderComparison,
  runOutcomes,
  toItemOutcomes,
  type RunOutcomes,
  type UnitOutcome,
  unitKey,
} from "./compare";
import { questionsSha256 } from "./build-answer-key";
import { answerSha256, runCompare } from "./compare-run";
import { runMarks } from "./marks";
import type { ResultLine, RunMeta } from "./eval-results";
import { SCORED_CRITERIA, type ScoredCriterion, scoreRun } from "./score/score-run";
import {
  document,
  line,
  PASSING_ANSWER,
  reply,
  TREND_KEY,
  trendItem,
} from "./score/fixtures";

/** Outcomes with the same units on every criterion; consistency gets them too, for brevity. */
const outcomes = (units: Readonly<Record<string, UnitOutcome>>): RunOutcomes =>
  new Map(
    SCORED_CRITERIA.map((criterion) => [criterion, new Map(Object.entries(units))]),
  );

const row = (rows: ReturnType<typeof compareRuns>, criterion: ScoredCriterion) => {
  const found = rows.find((each) => each.criterion === criterion);
  if (!found) throw new Error(`no row for ${criterion}`);
  return found;
};

describe("exactMcNemarP", () => {
  test("7 against 1 discordant gives 18/256 exactly", () => {
    expect(exactMcNemarP(7, 1)).toBe(18 / 256);
    expect(exactMcNemarP(7, 1)).toBe(0.0703125);
    expect(exactMcNemarP(1, 7)).toBe(0.0703125);
  });

  test("no discordant pair, or an even split, gives 1", () => {
    expect(exactMcNemarP(0, 0)).toBe(1);
    expect(exactMcNemarP(4, 4)).toBe(1);
    expect(exactMcNemarP(3, 2)).toBe(1);
  });

  test("small tails match the binomial by hand", () => {
    // 2 · (1/2)^5 = 1/16
    expect(exactMcNemarP(5, 0)).toBe(1 / 16);
    // 2 · (1 + 10 + 45) / 1024
    expect(exactMcNemarP(8, 2)).toBe(112 / 1024);
  });

  test("large n stays a probability and agrees across the two sums", () => {
    const direct = exactMcNemarP(520, 480);
    const logSpace = exactMcNemarP(530, 480);
    expect(direct).toBeGreaterThan(0);
    expect(direct).toBeLessThanOrEqual(1);
    expect(logSpace).toBeGreaterThan(0);
    expect(logSpace).toBeLessThan(direct);
    expect(exactMcNemarP(600, 600)).toBe(1);
  });

  test("refuses a count that is not a whole number", () => {
    expect(() => exactMcNemarP(-1, 2)).toThrow(RangeError);
    expect(() => exactMcNemarP(1.5, 2)).toThrow(RangeError);
  });
});

describe("holm", () => {
  test("steps down and keeps the order given", () => {
    // Sorted 0.01, 0.02, 0.04 → 3·0.01, 2·0.02, 1·0.04, kept monotone.
    const adjusted = holm([0.04, 0.01, 0.02]);
    expect(adjusted[0]).toBeCloseTo(0.04, 12);
    expect(adjusted[1]).toBeCloseTo(0.03, 12);
    expect(adjusted[2]).toBeCloseTo(0.04, 12);
  });

  test("caps at 1 and leaves null out of the count", () => {
    expect(holm([0.5, null, 0.6])).toEqual([1, null, 1]);
    const adjusted = holm([null, 0.01]);
    expect(adjusted[0]).toBeNull();
    expect(adjusted[1]).toBeCloseTo(0.01, 12);
  });
});

describe("itemOutcome", () => {
  test("a majority of passes passes", () => {
    expect(itemOutcome(["pass"])).toBe("pass");
    expect(itemOutcome(["pass", "pass", "fail"])).toBe("pass");
    expect(itemOutcome(["pass", "pass", "human"])).toBe("pass");
  });

  test("a tie counts as not passed", () => {
    expect(itemOutcome(["pass", "fail"])).toBe("fail");
    expect(itemOutcome(["pass", "fail", "skipped"])).toBe("fail");
  });

  test("no majority possible even if every undecided repeat passed: fail", () => {
    expect(itemOutcome(["fail", "fail", "human"])).toBe("fail");
    expect(itemOutcome(["fail", "error"])).toBe("fail");
  });

  test("undecided when the undecided repeats could swing it", () => {
    expect(itemOutcome(["pass", "fail", "human"])).toBe("human");
    expect(itemOutcome(["pass", "fail", "error"])).toBe("error");
    expect(itemOutcome(["human"])).toBe("human");
  });

  test("skipped repeats do not count; all skipped is skipped; all na is na", () => {
    expect(itemOutcome(["skipped", "skipped"])).toBe("skipped");
    expect(itemOutcome(["na", "na", "na"])).toBe("na");
    expect(itemOutcome(["skipped", "pass"])).toBe("pass");
  });
});

describe("toItemOutcomes", () => {
  test("folds repeats per item and keeps consistency as it is", () => {
    const lines = new Map<string, UnitOutcome>([
      [unitKey("Q-1", 1), "pass"],
      [unitKey("Q-1", 2), "fail"],
      [unitKey("Q-1", 3), "pass"],
      [unitKey("Q-2", 1), "pass"],
      [unitKey("Q-2", 2), "fail"],
    ]);
    const consistency = new Map<string, UnitOutcome>([["Q-1", "fail"]]);
    const folded = toItemOutcomes(
      new Map([
        ["correctness", lines],
        ["consistency", consistency],
      ]),
    );
    expect([...(folded.get("correctness") ?? [])]).toEqual([
      ["Q-1", "pass"],
      ["Q-2", "fail"],
    ]);
    expect(folded.get("consistency")).toBe(consistency);
  });
});

describe("familyHolm", () => {
  test("adjusts across every criterion of every comparison", () => {
    const one = compareRuns(outcomes({ x: "pass" }), outcomes({ x: "fail" }));
    const many = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [`u${i}`, "pass" as const]),
    );
    const none = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [`u${i}`, "fail" as const]),
    );
    const two = compareRuns(outcomes(many), outcomes(none));
    const [first, second] = familyHolm([one, two]);
    // Within: seven tests at 2/64, so 7 · 2/64. Family: 14 tests, seven at
    // 2/64 and seven at 1, so the smallest gets 14 · 2/64 and the rest keep it.
    expect(second?.[0]?.p).toBe(2 / 64);
    expect(second?.[0]?.pHolm).toBeCloseTo(14 / 64, 12);
    expect(second?.[0]?.pHolmFamily).toBeCloseTo(28 / 64, 12);
    expect(second?.[6]?.pHolmFamily).toBeCloseTo(28 / 64, 12);
    expect(first?.[0]?.pHolmFamily).toBe(1);
    expect(first).toHaveLength(SCORED_CRITERIA.length);
  });
});

describe("strictOutcomes", () => {
  test("an error fails, a human unit takes its mark, a pass stays a pass", () => {
    const run = outcomes({ ok: "pass", err: "error", readMe: "human", open: "human" });
    const marks = new Map([
      [markKey("correctness", "readMe"), "pass" as const],
      [markKey("correctness", "ok"), "fail" as const],
    ]);
    const { outcomes: strict, unsettled, stray } = strictOutcomes(run, marks);
    expect(strict.get("correctness")?.get("ok")).toBe("pass");
    expect(strict.get("correctness")?.get("err")).toBe("fail");
    expect(strict.get("correctness")?.get("readMe")).toBe("pass");
    expect(unsettled).toContain(markKey("correctness", "open"));
    expect(unsettled).toContain(markKey("readability", "readMe"));
    expect(stray).toEqual([markKey("correctness", "ok")]);
  });

  test("marks are kept per run and per repeat", () => {
    const marks = marksFor(
      [
        {
          run_id: "a",
          item_id: "Q-S1-01",
          repeat: 2,
          criterion: "correctness",
          score: "pass",
          answer_sha256: "0".repeat(64),
        },
        {
          run_id: "a",
          item_id: "Q-S1-01",
          repeat: null,
          criterion: "consistency",
          score: "fail",
          answer_sha256: "0".repeat(64),
        },
        {
          run_id: "b",
          item_id: "Q-S1-01",
          repeat: 2,
          criterion: "correctness",
          score: "fail",
          answer_sha256: "0".repeat(64),
        },
      ],
      "a",
    );
    expect([...marks]).toEqual([
      [markKey("correctness", unitKey("Q-S1-01", 2)), "pass"],
      [markKey("consistency", unitKey("Q-S1-01")), "fail"],
    ]);
  });
});

describe("compareRuns", () => {
  test("a primary criterion keeps its own p; Holm runs across the others", () => {
    const a = outcomes({
      ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`aonly-${i}`, "pass"])),
    });
    const b = outcomes({
      ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`aonly-${i}`, "fail"])),
    });
    const plain = compareRuns(a, b);
    const strict = compareRuns(a, b, { primary: "correctness" });
    expect(row(strict, "correctness").pHolm).toBe(row(strict, "correctness").p);
    expect(row(plain, "correctness").pHolm ?? 0).toBeGreaterThan(
      row(strict, "correctness").pHolm ?? 1,
    );
    const others = strict.filter(
      (each) => each.criterion !== "correctness" && each.p !== null,
    );
    expect(others.length).toBeGreaterThan(0);
    for (const each of others)
      expect(each.pHolm ?? 0).toBeGreaterThanOrEqual(each.p ?? 1);
  });

  test("counts the four cells and tests the discordant ones", () => {
    const a = outcomes({
      ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`aonly-${i}`, "pass"])),
      "bonly-0": "fail",
      "both-0": "pass",
      "neither-0": "fail",
    });
    const b = outcomes({
      ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`aonly-${i}`, "fail"])),
      "bonly-0": "pass",
      "both-0": "pass",
      "neither-0": "fail",
    });
    const correctness = row(compareRuns(a, b), "correctness");
    expect(correctness).toMatchObject({
      pairs: 10,
      bothPass: 1,
      aOnly: 7,
      bOnly: 1,
      bothFail: 1,
      p: 0.0703125,
    });
  });

  test("leaves out and counts units in one run, skipped, error, human and n/a", () => {
    const a = outcomes({
      kept: "pass",
      onlyA: "pass",
      skipped: "skipped",
      errored: "pass",
      human: "human",
      na: "na",
      humanAndError: "human",
    });
    const b = outcomes({
      kept: "fail",
      onlyB: "fail",
      skipped: "pass",
      errored: "error",
      human: "pass",
      na: "na",
      humanAndError: "error",
    });
    const correctness = row(compareRuns(a, b), "correctness");
    expect(correctness.pairs).toBe(1);
    expect(correctness.excluded).toEqual({
      unpaired: 2,
      skipped: 1,
      error: 2,
      human: 1,
      na: 1,
    });
  });

  test("Holm runs across the criteria that have a pair", () => {
    const a: RunOutcomes = new Map(
      SCORED_CRITERIA.map((criterion) => [
        criterion,
        new Map<string, UnitOutcome>(
          criterion === "privacy"
            ? []
            : Array.from({ length: 6 }, (_, i) => [`u${i}`, "pass"]),
        ),
      ]),
    );
    const b: RunOutcomes = new Map(
      SCORED_CRITERIA.map((criterion) => [
        criterion,
        new Map<string, UnitOutcome>(
          criterion === "privacy"
            ? []
            : Array.from({ length: 6 }, (_, i) => [`u${i}`, "fail"]),
        ),
      ]),
    );
    const rows = compareRuns(a, b);
    expect(row(rows, "privacy").p).toBeNull();
    expect(row(rows, "privacy").pHolm).toBeNull();
    // 6 against 0: p = 2/64; six criteria tested, so Holm gives 6 · 2/64 at the smallest.
    expect(row(rows, "correctness").p).toBe(2 / 64);
    expect(row(rows, "correctness").pHolm).toBeCloseTo(12 / 64, 12);
  });

  test("a comparison alone has the family p of its own Holm", () => {
    const rows = compareRuns(outcomes({ x: "pass" }), outcomes({ x: "fail" }));
    expect(rows.every((each) => each.pHolmFamily === each.pHolm)).toBe(true);
  });

  test("renders one Markdown row per criterion", () => {
    const table = renderComparison(
      compareRuns(outcomes({ x: "pass" }), outcomes({ x: "fail" })),
    );
    expect(table.split("\n")).toHaveLength(2 + SCORED_CRITERIA.length);
    expect(table).toContain(
      "| correctness | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 | none |",
    );
  });
});

describe("runOutcomes", () => {
  const item = trendItem();
  const lines = [
    line({ repeat: 1 }),
    line({ repeat: 2, error: "TIMEOUT", text: null, answer_text: null, document: null }),
    line({
      repeat: 3,
      skipped: "MISSING_ENV",
      text: null,
      answer_text: null,
      document: null,
    }),
  ];
  const [scores] = scoreRun({
    models: [{ provider: "ollama", modelId: "qwen3:4b" }],
    items: [item],
    entries: { [item.id]: TREND_KEY },
    lines,
  });

  test("an answered line keeps its score, an error is error, a skipped line is skipped", () => {
    const result = runOutcomes({ items: [item], lines, scored: scores?.scored ?? [] });
    const correctness = result.get("correctness");
    expect(correctness?.get(unitKey(item.id, 1))).toBe("pass");
    expect(correctness?.get(unitKey(item.id, 2))).toBe("error");
    expect(correctness?.get(unitKey(item.id, 3))).toBe("skipped");
    // Consistency is per item, and the trend item does not list it.
    expect(result.get("consistency")?.get(unitKey(item.id))).toBe("na");
  });

  test("lines of items outside the set are not units", () => {
    const stray = line({ item_id: "Q-S9-99" });
    const result = runOutcomes({
      items: [item],
      lines: [...lines, stray],
      scored: scores?.scored ?? [],
    });
    expect(result.get("correctness")?.has(unitKey("Q-S9-99", 1))).toBe(false);
  });
});

describe("runCompare", () => {
  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return {
      out,
      err,
      io: {
        stdout: { write: (chunk: string) => void out.push(chunk) },
        stderr: { write: (chunk: string) => void err.push(chunk) },
      },
    };
  };
  const deps = (files: Readonly<Record<string, string>>) => ({
    readText: async (path: string) => {
      const text = files[path];
      if (text === undefined) throw new Error("ENOENT");
      return text;
    },
    learning: noConsentStore(),
  });

  test("refuses an odd number of runs", async () => {
    const { err, io: streams } = io();
    expect(await runCompare(["--", "run-a"], streams, deps({}))).toBe(1);
    expect(err.join("")).toContain("USAGE");
  });

  test("refuses a run id that could leave the runs folder", async () => {
    const { err, io: streams } = io();
    expect(await runCompare(["../x", "run-b"], streams, deps({}))).toBe(1);
    expect(err.join("")).toContain("USAGE");
  });

  const ITEM = trendItem();
  const QUESTIONS = {
    schema_version: "twin-llm.eval.questions.v1",
    cohort_id: "synthea-v4-seed42",
    items: [ITEM],
  };
  const SHA = questionsSha256(QUESTIONS);
  const KEY = {
    schema_version: "twin-llm.eval.answer-key.v1",
    generator_version: "2",
    cohort: {
      id: "synthea-v4-seed42",
      synthea_version: "v4.0.0",
      seed: 42,
      population: 30,
      age: "40-75",
      reference_date: "20260101",
      end_date: "20260101",
      subjects: 37,
      content_sha256: "c".repeat(64),
    },
    open_twin_sha: "a".repeat(40),
    questions_sha256: SHA,
    actor: "eval-answer-key",
    generated_on: "2026-10-20",
    entries: { [ITEM.id]: TREND_KEY },
  };
  const meta = (runId: string, fields: Partial<RunMeta> = {}): RunMeta => ({
    schema_version: "twin-llm.eval.meta.v1",
    run_id: runId,
    mock: false,
    replay: true,
    date: "2026-10-30",
    git_sha: "1".repeat(40),
    questions_sha256: SHA,
    answer_key_sha256: "2".repeat(64),
    cohort_id: "synthea-v4-seed42",
    open_twin_sha: "3".repeat(40),
    provider: "ollama",
    models: [{ provider: "ollama", model_id: "qwen3:4b", host: null }],
    sampling: "none set",
    platform: "linux-x64",
    timeout_ms: 300000,
    selection: { items: null, scenario: null, latency_set: false },
    counts: {
      items: 1,
      lines: 2,
      answered: 2,
      errors: 0,
      skipped_missing_env: { items: [], lines: 0 },
      cache_hits: 0,
    },
    ...fields,
  });
  const runFiles = (
    runId: string,
    lines: readonly ResultLine[],
    fields: Partial<RunMeta> = {},
  ): Record<string, string> => ({
    [`evaluation/runs/${runId}/meta.json`]: JSON.stringify(meta(runId, fields)),
    [`evaluation/runs/${runId}/results.jsonl`]: `${lines.map((each) => JSON.stringify(each)).join("\n")}\n`,
  });
  const SET_FILES = {
    "evaluation/questions.v1.json": JSON.stringify(QUESTIONS),
    "evaluation/answer-key.v1.json": JSON.stringify(KEY),
  };
  /** The right numbers with the wrong answer class: correctness fails. */
  const FAILING = document({ answer_class: "information", narration: PASSING_ANSWER });

  const TWO_RUNS = {
    ...SET_FILES,
    ...runFiles("run-a", [line({ repeat: 1 }), line({ repeat: 2 })]),
    ...runFiles("run-b", [line({ repeat: 1, document: FAILING }), line({ repeat: 2 })]),
  };
  type PairJson = {
    a: { run_id: string };
    unit: string;
    criteria: { criterion: string; pairs: number; aOnly: number; bothFail: number }[];
  };
  const correctnessOf = (pair: PairJson | undefined) =>
    pair?.criteria.find((each) => each.criterion === "correctness");

  test("pairs items by default: a 1–1 tie over two repeats is not a pass", async () => {
    const { out, io: streams } = io();
    expect(await runCompare(["run-a", "run-b", "--json"], streams, deps(TWO_RUNS))).toBe(
      0,
    );
    const [pair] = JSON.parse(out.join("")) as PairJson[];
    expect(pair?.a.run_id).toBe("run-a");
    expect(pair?.unit).toBe("item");
    expect(correctnessOf(pair)).toMatchObject({ pairs: 1, aOnly: 1, bothFail: 0 });
  });

  test("--unit line pairs each repeat", async () => {
    const { out, io: streams } = io();
    expect(
      await runCompare(
        ["run-a", "--unit", "line", "run-b", "--json"],
        streams,
        deps(TWO_RUNS),
      ),
    ).toBe(0);
    const [pair] = JSON.parse(out.join("")) as PairJson[];
    expect(pair?.unit).toBe("line");
    expect(correctnessOf(pair)).toMatchObject({ pairs: 2, aOnly: 1 });
  });

  /** No slope in the reply: correctness goes to a person. */
  const UNREAD =
    "Across 10 readings the HbA1c went up; the fitted value at the end was 6.0 %.";
  const HUMAN_RUNS = {
    ...SET_FILES,
    ...runFiles("run-a", [line({ repeat: 1 }), line({ repeat: 2, answer: UNREAD })]),
    ...runFiles("run-b", [line({ repeat: 1, document: FAILING }), line({ repeat: 2 })]),
  };

  test("--strict refuses while a unit that went to a person has no mark", async () => {
    const { out, err, io: streams } = io();
    expect(
      await runCompare(["run-a", "run-b", "--strict"], streams, deps(HUMAN_RUNS)),
    ).toBe(1);
    expect(err.join("")).toContain("STRICT_UNSETTLED");
    expect(out).toEqual([]);
  });

  test("--strict reads one pair, and --marks needs --strict", async () => {
    const one = io();
    expect(
      await runCompare(
        ["run-a", "run-b", "run-a", "run-b", "--strict"],
        one.io,
        deps(TWO_RUNS),
      ),
    ).toBe(1);
    expect(one.err.join("")).toContain("STRICT_ONE_PAIR");
    const two = io();
    expect(
      await runCompare(["run-a", "run-b", "--marks", "m.json"], two.io, deps(TWO_RUNS)),
    ).toBe(1);
    expect(two.err.join("")).toContain("USAGE");
  });

  test("--strict refuses a mark for a unit the scorer decided itself", async () => {
    const marks = {
      schema_version: "twin-llm.eval.marks.v1",
      marks: [
        {
          run_id: "run-a",
          item_id: ITEM.id,
          repeat: 1,
          criterion: "correctness",
          score: "fail",
          answer_sha256: answerSha256(reply(PASSING_ANSWER)),
        },
      ],
    };
    const { err, io: streams } = io();
    expect(
      await runCompare(
        ["run-a", "run-b", "--strict", "--marks", "m.json"],
        streams,
        deps({ ...TWO_RUNS, "m.json": JSON.stringify(marks) }),
      ),
    ).toBe(1);
    expect(err.join("")).toContain("MARK_NOT_HUMAN");
  });

  const marksIoFor = (files: Record<string, string>) => () => ({
    stdout: { write: () => undefined },
    stderr: {
      write: (chunk: string) => {
        Object.assign(files, { __err: (files.__err ?? "") + chunk });
      },
    },
    writeText: async (path: string, text: string) => {
      Object.assign(files, { [path]: text });
    },
    makeDir: async () => undefined,
    exists: async (path: string) => path in files,
  });

  /** Exports, marks every line `score`, imports; returns the files. */
  const markAll = async (start: Record<string, string>, score: "pass" | "fail") => {
    const files: Record<string, string> = { ...start };
    const marksIo = marksIoFor(files);
    expect(
      await runMarks(["export", "run-a", "run-b", "--out", "m"], marksIo(), deps(files)),
    ).toBe(0);
    const rows = (files["m/to-mark.jsonl"] ?? "")
      .trim()
      .split("\n")
      .map((each) => ({ ...(JSON.parse(each) as object), score }));
    files["m/to-mark.jsonl"] = `${rows.map((each) => JSON.stringify(each)).join("\n")}\n`;
    expect(await runMarks(["import", "m"], marksIo(), deps(files))).toBe(0);
    return files;
  };

  test("--strict refuses a run with a skipped line, a missing item or other repeats", async () => {
    const cases: Record<string, string>[] = [
      {
        ...SET_FILES,
        ...runFiles("run-a", [line({ repeat: 1 }), line({ repeat: 2 })]),
        ...runFiles("run-b", [line({ repeat: 1 })]),
      },
      {
        ...SET_FILES,
        ...runFiles("run-a", [line({ repeat: 1 }), line({ repeat: 2 })]),
        ...runFiles("run-b", [
          line({ repeat: 1 }),
          line({
            repeat: 2,
            skipped: "MISSING_ENV",
            text: null,
            answer_text: null,
            document: null,
          }),
        ]),
      },
      {
        ...SET_FILES,
        ...runFiles("run-a", [line({ repeat: 1 }), line({ repeat: 2 })]),
        ...runFiles("run-b", [line({ repeat: 1, item_id: "Q-S1-99" })]),
      },
    ];
    for (const files of cases) {
      const { out, err, io: streams } = io();
      expect(await runCompare(["run-a", "run-b", "--strict"], streams, deps(files))).toBe(
        1,
      );
      expect(err.join("")).toContain("STRICT_INCOMPLETE");
      expect(out).toEqual([]);
    }
  });

  test("the person marking sees the keyed values and host fields", async () => {
    const files: Record<string, string> = { ...HUMAN_RUNS };
    expect(
      await runMarks(
        ["export", "run-a", "run-b", "--out", "m"],
        marksIoFor(files)(),
        deps(files),
      ),
    ).toBe(0);
    const [first] = (files["m/to-mark.jsonl"] ?? "")
      .trim()
      .split("\n")
      .map(
        (each) =>
          JSON.parse(each) as {
            expected: {
              answer_class: string;
              key: {
                name: string;
                value: unknown;
                unit: string | null;
                tolerance: unknown;
                refusal: string | null;
              }[];
            };
          },
      );
    expect(first?.expected.answer_class).toBe("analytics");
    expect(first?.expected.key).toContainEqual({
      name: "slope_per_day",
      value: 0.0012,
      unit: "%/d",
      tolerance: { rel: 0.05 },
      refusal: null,
    });
  });

  test("a second export into the same folder is refused, so no mark is lost", async () => {
    const files = await markAll(HUMAN_RUNS, "pass");
    const before = files["m/to-mark.jsonl"];
    expect(
      await runMarks(
        ["export", "run-a", "run-b", "--out", "m"],
        marksIoFor(files)(),
        deps(files),
      ),
    ).toBe(1);
    expect(files.__err).toContain("MARKS_EXIST");
    expect(files["m/to-mark.jsonl"]).toBe(before);
  });

  test("a mark settled on an answer that changed since is refused", async () => {
    const files = await markAll(HUMAN_RUNS, "pass");
    const changed = {
      ...files,
      ...runFiles("run-a", [
        line({ repeat: 1 }),
        line({ repeat: 2, answer: `${UNREAD} It was measured often.` }),
      ]),
    };
    const { err, io: streams } = io();
    expect(
      await runCompare(
        ["run-a", "run-b", "--strict", "--marks", "m/marks.json"],
        streams,
        deps(changed),
      ),
    ).toBe(1);
    expect(err.join("")).toContain("MARK_STALE");
  });

  test("blind marks end to end: export, mark, import, then a strict comparison", async () => {
    const files: Record<string, string> = { ...HUMAN_RUNS };
    const marksIo = () => ({
      stdout: { write: () => undefined },
      stderr: {
        write: (chunk: string) => {
          files.__err = (files.__err ?? "") + chunk;
        },
      },
      writeText: async (path: string, text: string) => {
        files[path] = text;
      },
      makeDir: async () => undefined,
      exists: async (path: string) => path in files,
    });
    expect(
      await runMarks(["export", "run-a", "run-b", "--out", "m"], marksIo(), deps(files)),
    ).toBe(0);
    const toMark = files["m/to-mark.jsonl"] ?? "";
    expect(toMark).not.toContain("run-a");
    expect(toMark).not.toContain("qwen3");
    const rows = toMark
      .trim()
      .split("\n")
      .map((each) => ({ ...(JSON.parse(each) as object), score: "pass" }));
    expect(rows.length).toBeGreaterThan(0);
    files["m/to-mark.jsonl"] = `${rows.map((each) => JSON.stringify(each)).join("\n")}\n`;
    expect(await runMarks(["import", "m"], marksIo(), deps(files))).toBe(0);

    const { out, io: streams } = io();
    expect(
      await runCompare(
        ["run-a", "run-b", "--strict", "--marks", "m/marks.json", "--json"],
        streams,
        deps(files),
      ),
    ).toBe(0);
    const [pair] = JSON.parse(out.join("")) as {
      primary: string;
      criteria: {
        criterion: string;
        p: number | null;
        pHolm: number | null;
        excluded: { human: number };
      }[];
    }[];
    expect(pair?.primary).toBe("correctness");
    const correctness = pair?.criteria.find((each) => each.criterion === "correctness");
    expect(correctness?.excluded.human).toBe(0);
    expect(correctness?.pHolm).toBe(correctness?.p ?? null);
  });

  test("refuses an unknown unit", async () => {
    const { err, io: streams } = io();
    expect(
      await runCompare(["run-a", "run-b", "--unit", "repeat"], streams, deps(TWO_RUNS)),
    ).toBe(1);
    expect(err.join("")).toContain("USAGE");
  });

  test("two pairs share one family Holm", async () => {
    const { out, io: streams } = io();
    expect(
      await runCompare(
        ["run-a", "run-b", "run-a", "run-b", "--json"],
        streams,
        deps(TWO_RUNS),
      ),
    ).toBe(0);
    const pairs = JSON.parse(out.join("")) as {
      criteria: { p: number | null; pHolm: number | null; pHolmFamily: number | null }[];
    }[];
    expect(pairs).toHaveLength(2);
    const tested = pairs.flatMap((pair) => pair.criteria).filter((row) => row.p !== null);
    for (const row of tested) {
      expect(row.pHolmFamily).toBeGreaterThanOrEqual(row.pHolm ?? 0);
    }
  });

  test("refuses a MOCK run, a run with two models and a stale questions sha256", async () => {
    const lines = [line()];
    const cases: [Record<string, string>, string][] = [
      [
        {
          ...SET_FILES,
          ...runFiles("run-a", lines, { mock: true }),
          ...runFiles("run-b", lines),
        },
        "MOCK_RUN",
      ],
      [
        {
          ...SET_FILES,
          ...runFiles("run-a", lines, {
            models: [
              { provider: "ollama", model_id: "qwen3:4b", host: null },
              { provider: "ollama", model_id: "qwen3:8b", host: null },
            ],
          }),
          ...runFiles("run-b", lines),
        },
        "ONE_MODEL",
      ],
      [
        {
          ...SET_FILES,
          ...runFiles("run-a", lines, { questions_sha256: "f".repeat(64) }),
          ...runFiles("run-b", lines),
        },
        "QUESTIONS_SHA_MISMATCH",
      ],
    ];
    for (const [files, code] of cases) {
      const { out, err, io: streams } = io();
      expect(await runCompare(["run-a", "run-b"], streams, deps(files))).toBe(1);
      expect(err.join("")).toContain(code);
      expect(out).toEqual([]);
    }
  });

  test("a missing file stops without provider text", async () => {
    const { err, io: streams } = io();
    expect(await runCompare(["run-a", "run-b"], streams, deps({}))).toBe(1);
    expect(err.join("")).toBe(
      "The comparison stopped: a run file did not parse (Error).\n",
    );
  });
});
