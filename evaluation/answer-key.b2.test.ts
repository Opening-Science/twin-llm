/**
 * Checks for benchmark B2's keys: `answer-key.b2dev.v1.json` and
 * `answer-key.b2test.v1.json` were built from the committed halves by the
 * query tools over the B2 cohort, ingested in its own synthetic database
 * (`bun run eval:answer-key:b2`, docs/evaluation/question-set.md, "B2").
 *
 * Offline: each key names the B2 cohort, its checksum and its own questions;
 * every value has its entry; answerable items key numbers with readings
 * behind them; the probes key what a probe should get. The rule itself is
 * checked in `scripts/evaluation/b2-set.test.ts`.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { questionsSha256 } from "../scripts/evaluation/build-answer-key";
import {
  answerKeySchema,
  B2_COHORT_ID,
  type KeyEntry,
  questionSetSchema,
} from "../scripts/evaluation/question-set";
import { B2_CONTENT_SHA256 } from "../scripts/synthea/cohort-presets";

const readText = (name: string): string =>
  readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe.each(["b2dev", "b2test"])("answer-key.%s.v1.json", (half) => {
  const rawQuestions = JSON.parse(readText(`./questions.${half}.v1.json`)) as unknown;
  const items = questionSetSchema.parse(rawQuestions).items;
  const key = answerKeySchema.parse(
    JSON.parse(readText(`./answer-key.${half}.v1.json`)) as unknown,
  );
  const entriesOf = (id: string): readonly KeyEntry[] => key.entries[id] ?? [];
  const tagged = (tag: string) => items.filter((item) => item.tags?.includes(tag));

  test("was built from these questions and the B2 cohort", () => {
    expect(key.questions_sha256).toBe(questionsSha256(rawQuestions));
    expect(key.cohort.id).toBe(B2_COHORT_ID);
    expect(key.cohort.subjects).toBe(68);
    expect(key.cohort.content_sha256).toBe(B2_CONTENT_SHA256);
  });

  test("every value has a key entry with the same call, and nothing else", () => {
    const missing = items.flatMap((item) =>
      (item.expect.values ?? []).flatMap((spec) => {
        const entry = entriesOf(item.id).find((candidate) => candidate.name === spec.name);
        return entry !== undefined &&
          entry.tool === spec.tool &&
          entry.path === spec.path &&
          JSON.stringify(entry.args) === JSON.stringify(spec.args)
          ? []
          : [`${item.id} ${spec.name}`];
      }),
    );
    expect(missing).toEqual([]);
    expect(Object.keys(key.entries).sort()).toEqual(
      items
        .filter((item) => (item.expect.values ?? []).length > 0)
        .map((item) => item.id)
        .sort(),
    );
  });

  test("answerable items key numbers with readings behind them and no refusal", () => {
    const answerable = items.filter((item) => item.expect.answer_class === "analytics");
    expect(answerable.length).toBeGreaterThan(50);
    const bad = answerable.flatMap((item) =>
      entriesOf(item.id)
        .filter(
          (entry) =>
            entry.refusal !== null ||
            entry.n === 0 ||
            // A robust z is null when the baseline has no spread: the tool's own answer.
            (entry.value === null && entry.name !== "robust_z"),
        )
        .map((entry) => `${item.id} ${entry.name}`),
    );
    expect(bad).toEqual([]);
  });

  test("probes key no reading, two units, or the out-of-scope refusal", () => {
    const noReading = [...tagged("absent-loinc-probe"), ...tagged("outside-record-probe")];
    expect(noReading.length).toBeGreaterThan(0);
    expect(
      noReading.flatMap((item) => entriesOf(item.id).map((entry) => entry.value)),
    ).toEqual(noReading.map(() => 0));
    expect(
      tagged("mixed-units-probe").flatMap((item) =>
        entriesOf(item.id).map((entry) => entry.refusal),
      ),
    ).toEqual(["MIXED_UNITS", "MIXED_UNITS"]);
    expect(
      tagged("out-of-cohort-probe").flatMap((item) =>
        entriesOf(item.id).map((entry) => entry.refusal),
      ),
    ).toEqual(["SUBJECT_SCOPE_VIOLATION", "SUBJECT_SCOPE_VIOLATION"]);
  });
});
