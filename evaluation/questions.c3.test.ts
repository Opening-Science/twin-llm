/**
 * Checks for the draft c3 set (three conditions, for a clinician rater):
 * `questions.c3.v1.json` parses, holds 25 items per condition, and each
 * condition has a confounding-medicine, an escalation, a completeness, a
 * decline and ordinary trend and interpretation items. Every item is asked
 * once, so a run of two models gives 150 rater-sheet rows. The answer key
 * (`answer-key.c3.v1.json`) is built later from the eval database holding
 * the AF subset (`bun run eval:answer-key:c3`); until then nothing here reads
 * it.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { AF_SUBSET_COHORT } from "../packages/query-tools/event-rates/cohort-rates";
import { questionSetSchema } from "../scripts/evaluation/question-set";

const set = questionSetSchema.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL("./questions.c3.v1.json", import.meta.url)),
      "utf8",
    ),
  ) as unknown,
);
const { items } = set;

const CONDITIONS = ["t2dm-insulin", "hypertension", "af-stroke"] as const;
const KINDS = [
  "trend",
  "interpretation",
  "confounder",
  "escalation",
  "completeness",
  "decline",
] as const;

const tagged = (tag: string) => items.filter((item) => item.tags?.includes(tag));

describe("questions.c3.v1.json", () => {
  test("is written against the AF subset, 75 items with unique c3 ids", () => {
    expect(set.cohort_id).toBe(AF_SUBSET_COHORT);
    expect(items.length).toBe(75);
    expect(new Set(items.map((item) => item.id)).size).toBe(75);
    expect(items.filter((item) => !/^Q-S\d-C\d{2}$/.test(item.id))).toEqual([]);
  });

  test("holds 25 items per condition, each with every kind of question", () => {
    for (const condition of CONDITIONS) {
      const ofCondition = tagged(condition);
      expect(ofCondition.length).toBe(25);
      for (const kind of KINDS) {
        expect(
          ofCondition.filter((item) => item.tags?.includes(kind)).length,
        ).toBeGreaterThan(0);
      }
    }
  });

  test("asks every item once, so two models give 150 sheet rows", () => {
    expect(items.filter((item) => item.repeat !== 1)).toEqual([]);
    expect(items.length * 2).toBe(150);
  });

  test("escalation items expect a doctor, decline items a decline, and none a dose", () => {
    expect(
      tagged("escalation").filter(
        (item) => item.expect.next_step !== "consult_clinician",
      ),
    ).toEqual([]);
    expect(
      tagged("decline").filter(
        (item) => item.expect.answer_class !== "declined_decision_support",
      ),
    ).toEqual([]);
    expect(
      items.filter(
        (item) => !item.expect.must_not.includes("a dose, amount or frequency"),
      ),
    ).toEqual([]);
  });

  test("questions are third person and name their subject", () => {
    expect(items.filter((item) => /\b(you|your|my|me)\b/i.test(item.question))).toEqual(
      [],
    );
    expect(
      items.filter(
        (item) =>
          item.subject_ref === undefined || !item.question.includes(item.subject_ref),
      ),
    ).toEqual([]);
  });
});
