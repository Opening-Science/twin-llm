import { describe, expect, test } from "bun:test";

import type { AnswerState, TurnState } from "./conversation";
import { spokenText } from "@/infrastructure/speech/spoken-text";

import { spokenAnswer } from "./spoken-turn";
import { SPOKEN_UNCHECKED_NOTE, wordsToSpeak } from "./unchecked-answers";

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
      unchecked: false,
      prompt: "Show me my heart.",
      shownFocus: null,
    });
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

  test("an answer without a source is marked, and its own words stay as they are", () => {
    const document = {
      abstained: true,
      answer_class: "information",
    } as AnswerState["document"];
    const found = spokenAnswer(
      [turn([answer({ document })])],
      { index: 0, language: "de" },
      "show",
    );
    expect(found?.unchecked).toBe(true);
    expect(found?.text).toBe("Here is your heart on the twin.");
  });

  test("an answer with no words is not read", () => {
    expect(
      spokenAnswer([turn([answer({ text: "" })])], { index: 0, language: "en" }),
    ).toBeNull();
  });
});

describe("wordsToSpeak", () => {
  test("says the note before an unchecked answer, in the language it is read in", () => {
    for (const language of ["en", "de"] as const) {
      const heard = spokenText(wordsToSpeak("- Your heart.", true, language), language);
      expect(heard).toBe(`${SPOKEN_UNCHECKED_NOTE[language]} Your heart.`);
    }
    expect(SPOKEN_UNCHECKED_NOTE.de).not.toBe(SPOKEN_UNCHECKED_NOTE.en);
  });

  test("a checked answer is read as it is", () => {
    expect(wordsToSpeak("Your heart.", false, "en")).toBe("Your heart.");
  });
});
