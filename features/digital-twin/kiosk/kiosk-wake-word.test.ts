import { describe, expect, test } from "bun:test";

import { SPEECH_SAMPLE_RATE } from "@/infrastructure/speech/wav";

import {
  clipQuestion,
  MAX_WAKE_QUESTION_SECONDS,
  withoutWakePhrase,
} from "./kiosk-wake-word";

describe("the kiosk's wake word", () => {
  test("a question longer than the limit is cut, a shorter one kept whole", () => {
    const long = new Float32Array((MAX_WAKE_QUESTION_SECONDS + 5) * SPEECH_SAMPLE_RATE);
    expect(clipQuestion(long).length).toBe(
      MAX_WAKE_QUESTION_SECONDS * SPEECH_SAMPLE_RATE,
    );
    expect(clipQuestion(new Float32Array(100)).length).toBe(100);
  });

  test("the phrase at the start of what was heard is dropped", () => {
    expect(withoutWakePhrase("Hey buddy. Show me the liver.", "Hey buddy")).toBe(
      "Show me the liver.",
    );
    expect(withoutWakePhrase("hey, buddy! show me", "Hey buddy")).toBe("show me");
    expect(withoutWakePhrase("Hey twin, zeig mir das Herz", "Hey twin")).toBe(
      "zeig mir das Herz",
    );
  });

  test("anything else is left as heard, and the phrase alone stays", () => {
    expect(withoutWakePhrase("Show me the heart", "Hey buddy")).toBe("Show me the heart");
    expect(withoutWakePhrase("Hey buddy.", "Hey buddy")).toBe("Hey buddy.");
  });
});
