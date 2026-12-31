import { describe, expect, test } from "bun:test";

import { helpSentence } from "@/infrastructure/crisis-help";

import type { AnswerState, TurnState } from "./conversation";
import { readsNow, type SpokenAnswer, spokenAnswer } from "./spoken-turn";

const answer = (over: Partial<AnswerState>): AnswerState => ({
  id: "t1:m1",
  modelId: "m1",
  modelName: "Model one",
  status: "COMPLETE",
  text: "Answer: Here is your heart on the twin.\n\nUncertainty: Synthetic data.",
  metrics: null,
  ...over,
});

const turn = (answers: readonly AnswerState[]): TurnState => ({
  id: "t1",
  prompt: "Show me my heart.",
  answers,
});

describe("spokenAnswer", () => {
  test("the finished answer's Answer section, to read aloud", () => {
    expect(spokenAnswer([turn([answer({})])], { index: 0, language: "en" })).toEqual({
      id: "t1:m1",
      text: "Here is your heart on the twin.",
      language: "en",
      help: false,
      prompt: "Show me my heart.",
      shownFocus: null,
    });
  });

  test("help the model asked for is read from the fixed text, in the language of its words", () => {
    const spoken = { index: 0, language: "de" } as const;
    const asked = answer({ text: "HELP: 143. A synthetic reply." });
    const help = { kind: "general", language: "en" } as const;
    const found = spokenAnswer([turn([asked])], spoken);
    expect([found?.text, found?.language]).toEqual([helpSentence(help), "en"]);
    for (const over of [{ status: "FAILED" }, { stopped: true }] as const) {
      const cut = spokenAnswer([turn([{ ...asked, ...over }])], spoken);
      expect(cut?.text).toBe(helpSentence(help));
    }
  });

  test("a help card is read although another model ended first, and only once", () => {
    const spoken = { index: 0, language: "en" } as const;
    const slow = answer({ id: "t1:m2", text: "HELP: 143.", status: "STREAMING" });
    const first = spokenAnswer([turn([answer({}), slow])], spoken) as SpokenAnswer;
    expect([first.id, first.help]).toEqual(["t1:m1", false]);
    expect(readsNow(first, spoken, null)).toBe(true);
    const ended = [turn([answer({}), { ...slow, status: "COMPLETE" as const }])];
    const card = spokenAnswer(ended, spoken) as SpokenAnswer;
    expect([card.id, card.help]).toEqual(["t1:m2", true]);
    expect(readsNow(card, spoken, { index: 0, help: false })).toBe(true);
    expect(readsNow(card, spoken, { index: 0, help: true })).toBe(false);
    expect(readsNow(first, spoken, { index: 0, help: false })).toBe(false);
  });

  test("nothing for a typed turn or one not there yet", () => {
    expect(spokenAnswer([turn([answer({})])], null)).toBeNull();
    expect(spokenAnswer([], { index: 0, language: "en" })).toBeNull();
  });

  test("waits while answers stream, and skips failed, stopped and refused ones", () => {
    const spoken = { index: 0, language: "de" } as const;
    expect(spokenAnswer([turn([answer({ status: "STREAMING" })])], spoken)).toBeNull();
    expect(
      spokenAnswer(
        [
          turn([
            answer({ id: "a", status: "FAILED" }),
            answer({ id: "b", stopped: true }),
            answer({ id: "c", refusal: "Not on this model." }),
            answer({ id: "d", text: "Answer: Dein Herz." }),
          ]),
        ],
        spoken,
      )?.id,
    ).toBe("d");
  });

  test("an answer without a source is read only when such answers are shown", () => {
    const abstained = answer({
      document: {
        abstained: true,
        answer_class: "information",
      } as AnswerState["document"],
    });
    const spoken = { index: 0, language: "en" } as const;
    expect(spokenAnswer([turn([abstained])], spoken)).toBeNull();
    expect(spokenAnswer([turn([abstained])], spoken, "show")?.text).toBe(
      "Here is your heart on the twin.",
    );
    const declined = answer({
      document: {
        abstained: true,
        answer_class: "declined_decision_support",
      } as AnswerState["document"],
    });
    expect(spokenAnswer([turn([declined])], spoken, "show")).toBeNull();
  });

  test("an answer with no words is not read", () => {
    expect(
      spokenAnswer([turn([answer({ text: "" })])], { index: 0, language: "en" }),
    ).toBeNull();
  });
});
