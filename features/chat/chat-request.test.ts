import { describe, expect, test } from "bun:test";

import { chatRequestSchema, currentPrompt } from "./chat-request";

describe("currentPrompt", () => {
  test("the last user message, skipping a trailing answer", () => {
    expect(
      currentPrompt([
        { role: "user", content: "first" },
        { role: "assistant", content: "answer" },
        { role: "user", content: "second" },
      ]),
    ).toBe("second");
    expect(
      currentPrompt([
        { role: "user", content: "only" },
        { role: "assistant", content: "answer" },
      ]),
    ).toBe("only");
    expect(currentPrompt([])).toBe("");
  });
});

describe("chatRequestSchema", () => {
  const base = {
    modelId: "qwen3:8b",
    turnId: "turn-synthetic-1",
    messages: [{ role: "user", content: "How did synthetic subject 29bbf012 sleep?" }],
  };

  test("takes the stored answer row to move to another model, when given", () => {
    const parsed = chatRequestSchema.safeParse({
      ...base,
      changesAnswerId: "answer-synthetic-1",
    });
    expect(parsed.success && parsed.data.changesAnswerId).toBe("answer-synthetic-1");
    expect(chatRequestSchema.safeParse(base).success).toBe(true);
    expect(chatRequestSchema.safeParse({ ...base, changesAnswerId: "" }).success).toBe(
      false,
    );
  });
});
