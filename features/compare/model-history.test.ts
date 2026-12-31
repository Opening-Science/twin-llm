import { describe, expect, test } from "bun:test";

import type { ResponseDocumentV1 } from "@/infrastructure/response-document/document-v1";

import type { AnswerState, TurnState } from "./conversation";
import { historyForTurn, modelHistory } from "./model-history";

/** SPEC 8.4, with synthetic prompts only. */

const answer = (modelId: string, over: Partial<AnswerState> = {}): AnswerState => ({
  id: `row-${modelId}`,
  modelId,
  modelName: modelId,
  status: "COMPLETE",
  text: `${modelId} says 72 bpm.`,
  metrics: null,
  ...over,
});

const turn = (
  id: string,
  prompt: string,
  answers: readonly AnswerState[],
  over: Partial<TurnState> = {},
): TurnState => ({
  id,
  prompt,
  answers,
  ...over,
});

const WITHHELD = {
  abstained: true,
  answer_class: "information",
} as unknown as ResponseDocumentV1;
const DECLINED = {
  abstained: false,
  answer_class: "declined_decision_support",
} as unknown as ResponseDocumentV1;

describe("the history each model receives", () => {
  test("its own finished answers only, never another model's", () => {
    const earlier = [
      turn("t1", "Heart rate for subject 29bbf012?", [answer("a"), answer("b")]),
    ];
    expect(modelHistory(earlier, turn("t2", "And sleep?", []), "a")).toEqual([
      { role: "user", content: "Heart rate for subject 29bbf012?" },
      { role: "assistant", content: "a says 72 bpm." },
      { role: "user", content: "And sleep?" },
    ]);
  });

  test("a skill turn reads back as /skill prompt", () => {
    const earlier = [turn("t1", "last week", [answer("a")], { skill: "sleep" })];
    expect(modelHistory(earlier, turn("t2", "More?", []), "a")[0]).toEqual({
      role: "user",
      content: "/sleep last week",
    });
  });

  test("failed, stopped, withheld, declined, empty or missing answers leave the prompt alone", () => {
    const cases: readonly (AnswerState | null)[] = [
      answer("a", { status: "FAILED" }),
      answer("a", { status: "FAILED", stopped: true }),
      answer("a", { document: WITHHELD }),
      answer("a", { document: DECLINED }),
      answer("a", { text: "  " }),
      answer("a", { status: "STREAMING" }),
      null,
    ];
    for (const each of cases) {
      const earlier = [turn("t1", "Earlier?", each === null ? [answer("b")] : [each])];
      expect(modelHistory(earlier, turn("t2", "Now?", []), "a")).toEqual([
        { role: "user", content: "Earlier?" },
        { role: "user", content: "Now?" },
      ]);
    }
  });

  test("an answer without a source is dropped when withheld, kept when shown", () => {
    const earlier = [turn("t1", "Earlier?", [answer("a", { document: WITHHELD })])];
    const now = turn("t2", "Now?", []);
    expect(modelHistory(earlier, now, "a", "withhold")).toEqual([
      { role: "user", content: "Earlier?" },
      { role: "user", content: "Now?" },
    ]);
    expect(modelHistory(earlier, now, "a", "show")).toEqual([
      { role: "user", content: "Earlier?" },
      { role: "assistant", content: "a says 72 bpm." },
      { role: "user", content: "Now?" },
    ]);
    expect(historyForTurn([...earlier, now], "t2", "a", "show")).toHaveLength(3);
  });

  test("a declined answer stays out of the history in both choices", () => {
    const earlier = [turn("t1", "Dose?", [answer("a", { document: DECLINED })])];
    for (const choice of ["withhold", "show"] as const) {
      expect(modelHistory(earlier, turn("t2", "Now?", []), "a", choice)).toEqual([
        { role: "user", content: "Dose?" },
        { role: "user", content: "Now?" },
      ]);
    }
  });

  test("a leaked thinking block never goes back to the model", () => {
    const earlier = [
      turn("t1", "Q?", [answer("a", { text: "<think>hidden</think>Visible answer." })]),
    ];
    expect(modelHistory(earlier, turn("t2", "Now?", []), "a")[1]).toEqual({
      role: "assistant",
      content: "Visible answer.",
    });
  });

  test("historyForTurn uses the turns before the named one", () => {
    const turns = [
      turn("t1", "One?", [answer("a")]),
      turn("t2", "Two?", [answer("a")]),
      turn("t3", "Three?", []),
    ];
    expect(historyForTurn(turns, "t2", "a").map((message) => message.content)).toEqual([
      "One?",
      "a says 72 bpm.",
      "Two?",
    ]);
  });

  test("at most 100 messages, starting on a prompt", () => {
    const earlier = Array.from({ length: 80 }, (_, index) =>
      turn(`t${index}`, `Q${index}`, [answer("a")]),
    );
    const messages = modelHistory(earlier, turn("now", "Last?", []), "a");
    expect(messages.length).toBeLessThanOrEqual(100);
    expect(messages[0]?.role).toBe("user");
    expect(messages.at(-1)).toEqual({ role: "user", content: "Last?" });
  });
});

describe("images in the history", () => {
  const IMAGE = { mediaType: "image/jpeg" as const, data: "/9j/4AAQ" };

  test("only the current prompt carries images, while this tab holds them", () => {
    const messages = modelHistory(
      [turn("t1", "Earlier?", [answer("a")], { images: [IMAGE], imageCount: 1 })],
      turn("t2", "This one?", [], { images: [IMAGE, IMAGE], imageCount: 2 }),
      "a",
    );
    expect(messages).toEqual([
      {
        role: "user",
        content: "Earlier?\n\n[An image was shared here and is not kept.]",
      },
      { role: "assistant", content: "a says 72 bpm." },
      { role: "user", content: "This one?", images: [IMAGE, IMAGE] },
    ]);
  });

  test("a saved turn's images become the placeholder line, now and later", () => {
    const saved = turn("t1", "What is this?", [], { imageCount: 2 });
    expect(modelHistory([], saved, "a")).toEqual([
      {
        role: "user",
        content: "What is this?\n\n[2 images were shared here and are not kept.]",
      },
    ]);
    expect(modelHistory([saved], turn("t2", "And now?", []), "a")[0]?.content).toBe(
      "What is this?\n\n[2 images were shared here and are not kept.]",
    );
  });

  test("the placeholder line still fits after a prompt at the length limit", () => {
    const long = "x".repeat(32_000);
    const [message] = modelHistory([], turn("t1", long, [], { imageCount: 1 }), "a");
    expect(message?.content.length).toBe(32_000);
    expect(message?.content.endsWith("[An image was shared here and is not kept.]")).toBe(
      true,
    );
  });
});

describe("a prompt of images only", () => {
  const IMAGE = { mediaType: "image/jpeg" as const, data: "/9j/4AAQ" };

  test("goes with no words while this tab holds the images", () => {
    expect(
      modelHistory([], turn("t1", "", [], { images: [IMAGE], imageCount: 1 }), "a"),
    ).toEqual([{ role: "user", content: "", images: [IMAGE] }]);
  });

  test("reads back as the placeholder line alone, later and after a reload", () => {
    const saved = turn("t1", "", [answer("a")], { imageCount: 1 });
    expect(modelHistory([saved], turn("t2", "And?", []), "a")).toEqual([
      { role: "user", content: "[An image was shared here and is not kept.]" },
      { role: "assistant", content: "a says 72 bpm." },
      { role: "user", content: "And?" },
    ]);
    expect(modelHistory([], saved, "a")).toEqual([
      { role: "user", content: "[An image was shared here and is not kept.]" },
    ]);
  });
});
