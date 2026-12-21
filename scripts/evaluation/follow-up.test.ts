import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import {
  type EarlierTurn,
  earlierRecord,
  followUpMessages,
  keptAnswer,
} from "./follow-up";
import { generateV1fSet, type V1fSubjects } from "./generate-v1f";
import { questionSchema, questionSetSchema } from "./question-set";

const ROOT = join(import.meta.dir, "../..");
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8")) as unknown;

const answered: EarlierTurn = {
  prompt: "What is the most recent HbA1c for synthetic subject abc?",
  text: "Okay, thinking. </think>\n## Answer\nHbA1c was 5.4 %.",
  document: { abstained: false, answer_class: "analytics" },
};

const withheld: EarlierTurn = {
  prompt: "Hi, can I ask you some questions about synthetic subject abc?",
  text: "## Answer\nSure.",
  document: { abstained: true, answer_class: "analytics" },
};

const failed: EarlierTurn = {
  prompt: "What is their latest body weight?",
  text: null,
  document: null,
};

describe("follow-up history, as the chat builds it", () => {
  test("keeps a finished answer without its thinking", () => {
    expect(keptAnswer(answered)).toBe("## Answer\nHbA1c was 5.4 %.");
  });

  test("drops withheld and failed answers but keeps their prompts", () => {
    expect(keptAnswer(withheld)).toBeNull();
    expect(keptAnswer(failed)).toBeNull();
    expect(followUpMessages([withheld, failed, answered], "And their BMI?")).toEqual([
      { role: "user", content: withheld.prompt },
      { role: "user", content: failed.prompt },
      { role: "user", content: answered.prompt },
      { role: "assistant", content: "## Answer\nHbA1c was 5.4 %." },
      { role: "user", content: "And their BMI?" },
    ]);
  });

  test("a single question is one user message, as before v1f", () => {
    expect(followUpMessages([], "What is the most recent HbA1c?")).toEqual([
      { role: "user", content: "What is the most recent HbA1c?" },
    ]);
  });

  test("records what each earlier turn fed the scored one", () => {
    expect(earlierRecord(answered, 1)).toEqual({
      kept: true,
      withheld: false,
      failed: false,
      tool_calls: 1,
    });
    expect(earlierRecord(withheld, 0)).toEqual({
      kept: false,
      withheld: true,
      failed: false,
      tool_calls: 0,
    });
    expect(earlierRecord(failed, 0)).toEqual({
      kept: false,
      withheld: false,
      failed: true,
      tool_calls: 0,
    });
  });
});

describe("the v1f set", () => {
  const set = questionSetSchema.parse(readJson("evaluation/questions.v1f.v1.json"));

  test("is what the rule generates from the subject table", () => {
    expect(
      generateV1fSet(readJson("evaluation/v1f.subjects.json") as V1fSubjects),
    ).toEqual(set);
  });

  test("every item is a follow-up on its own subject, and the scored prompt names no subject", () => {
    const refs = set.items.map((item) => item.subject_ref);
    expect(new Set(refs).size).toBe(set.items.length);
    for (const item of set.items) {
      expect(item.id).toMatch(/^Q-S[15]-F\d{2}$/);
      expect(item.earlier?.[0]).toContain(item.subject_ref ?? "missing");
      expect(item.question).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    }
  });

  test("follow-up ids and earlier prompts go together", () => {
    const item = set.items[0];
    if (item === undefined) throw new Error("empty set");
    const { earlier: _earlier, ...single } = item;
    expect(questionSchema.safeParse(single).success).toBe(false);
    expect(questionSchema.safeParse({ ...item, id: "Q-S1-01" }).success).toBe(false);
  });

  test("the key holds a value for every data item", () => {
    const key = readJson("evaluation/answer-key.v1f.v1.json") as {
      entries: Record<string, unknown[]>;
    };
    for (const item of set.items) {
      if ((item.expect.values ?? []).length > 0)
        expect(key.entries[item.id]?.length).toBeGreaterThan(0);
    }
  });
});
