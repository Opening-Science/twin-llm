import { expect, test } from "bun:test";

import { EVERYDAY_QUESTIONS } from "./everyday-questions";
import { scoreQuestion } from "./everyday-score";

/**
 * The tuning questions stay answered. The held-out ones are not asserted
 * here, so they keep measuring what tuning did not see.
 */
test("Open the map finds the right dots for every tuning question", () => {
  const misses = EVERYDAY_QUESTIONS.filter((q) => !q.heldOut)
    .map((q) => scoreQuestion(q))
    .filter((scored) => !scored.pass)
    .map((scored) => scored.question.question);
  expect(misses).toEqual([]);
});
