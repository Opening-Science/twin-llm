import { describe, expect, test } from "bun:test";

import { SPEECH_SAMPLE_RATE } from "@/infrastructure/speech/wav";

import {
  MAX_WAKE_QUESTION_SECONDS,
  MIN_WAKE_QUESTION_SECONDS,
  QuestionRecorder,
  WAKE_PRE_ROLL_SECONDS,
  withoutWakePhrase,
} from "./kiosk-wake-word";

describe("the kiosk's wake word", () => {
  const RATE = SPEECH_SAMPLE_RATE;
  /** A recorder fed in 50 ms batches of one value, and what it hands over. */
  const recorder = () => {
    const questions: Float32Array[] = [];
    const r = new QuestionRecorder((audio) => questions.push(audio));
    const feed = (seconds: number, value: number) => {
      for (let i = 0; i < seconds * 20; i += 1)
        r.push(new Float32Array(RATE / 20).fill(value));
    };
    return { r, feed, questions };
  };

  test("nothing from before the last moments ahead of the phrase is handed over", () => {
    const { r, feed, questions } = recorder();
    feed(10, 1); // the room, before anyone says the phrase
    feed(WAKE_PRE_ROLL_SECONDS, 2); // the end of the phrase, as it is heard
    r.wake();
    feed(3, 3); // the question
    r.speechEnd();
    expect(questions).toHaveLength(1);
    const [question] = questions;
    expect(question.length).toBe((WAKE_PRE_ROLL_SECONDS + 3) * RATE);
    expect(question.includes(1)).toBe(false);
    expect(question.subarray(0, WAKE_PRE_ROLL_SECONDS * RATE).every((v) => v === 2)).toBe(
      true,
    );
    expect(r.recording).toBe(false);
  });

  test("copies what it is given, so a buffer that moves on changes nothing", () => {
    const { r, questions } = recorder();
    r.wake();
    const moving = new Float32Array(2 * RATE).fill(5);
    r.push(moving);
    moving.fill(9);
    r.speechEnd();
    expect(questions[0].includes(9)).toBe(false);
  });

  test("a pause right after the phrase does not end the question", () => {
    const { r, feed, questions } = recorder();
    r.wake();
    feed(0.5, 0);
    r.speechEnd();
    expect(questions).toHaveLength(0);
    feed(MIN_WAKE_QUESTION_SECONDS, 3);
    r.speechEnd();
    expect(questions).toHaveLength(1);
  });

  test("someone who never stops is cut at the longest question", () => {
    const { r, feed, questions } = recorder();
    r.wake();
    feed(MAX_WAKE_QUESTION_SECONDS + 5, 3);
    expect(questions).toHaveLength(1);
    expect(questions[0].length).toBeLessThanOrEqual(
      (WAKE_PRE_ROLL_SECONDS + MAX_WAKE_QUESTION_SECONDS) * RATE,
    );
  });

  test("clearing drops a question being recorded", () => {
    const { r, feed, questions } = recorder();
    r.wake();
    feed(3, 3);
    r.clear();
    r.speechEnd();
    expect(questions).toHaveLength(0);
    expect(r.recording).toBe(false);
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
