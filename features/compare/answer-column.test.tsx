import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MODEL_TIMED_OUT_SENTENCE } from "@/infrastructure/first-byte-timeout-fetch";

import { AnswerColumn, FAILED_HEADING } from "./answer-column";
import type { AnswerState } from "./conversation";
import { DEFAULT_UNCHECKED_ANSWERS } from "./unchecked-answers";

/** Synthetic answers only; no person's data. */

const answer = (over: Partial<AnswerState> = {}): AnswerState => ({
  id: "answer-synthetic-1",
  modelId: "qwen3:4b",
  modelName: "Qwen3 4B",
  status: "FAILED",
  text: "",
  metrics: null,
  ...over,
});

const render = (each: AnswerState) =>
  renderToStaticMarkup(
    createElement(AnswerColumn, {
      answer: each,
      prompt: "How did synthetic subject 29bbf012 sleep?",
      catalog: null,
      uncheckedAnswers: DEFAULT_UNCHECKED_ANSWERS,
      onRetry: () => undefined,
    }),
  );

describe("a failed answer", () => {
  test("a model out of time says so, with Try again", () => {
    const html = render(answer({ timedOut: true }));
    expect(html).toContain(MODEL_TIMED_OUT_SENTENCE.replaceAll("'", "&#x27;"));
    expect(html).not.toContain(FAILED_HEADING);
    expect(html).toContain("Try again");
  });

  test("any other failure keeps its own heading", () => {
    const html = render(answer());
    expect(html).toContain(FAILED_HEADING);
    expect(html).not.toContain("in time");
  });
});
