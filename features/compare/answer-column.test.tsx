import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { HELP_SHOWN, helpSentence } from "@/infrastructure/crisis-help";
import { MODEL_TIMED_OUT_SENTENCE } from "@/infrastructure/first-byte-timeout-fetch";

import {
  AnswerColumn,
  FAILED_HEADING,
  LOST_HEADING,
  READING_STORED_LINE,
} from "./answer-column";
import { refusalOfBody } from "./answer-stream";
import type { AnswerState } from "./conversation";
import { DEFAULT_UNCHECKED_ANSWERS } from "./unchecked-answers";

/** Synthetic answers only; no person's data. */

const HELP_BODY = { code: HELP_SHOWN, error: helpSentence("crisis") };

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

describe("a lost answer (#1012)", () => {
  test("while its stored row is read, a calm status and no alarm or Try again", () => {
    const html = render(
      answer({ lost: true, readingStoredSince: "2026-11-14T10:00:00.000Z" }),
    );
    expect(html).toContain(READING_STORED_LINE.replaceAll("'", "&#x27;"));
    expect(html).toContain('role="status"');
    expect(html).not.toContain(LOST_HEADING);
    expect(html).not.toContain("Try again");
  });

  test("once reading gives up, the lost notice with Try again", () => {
    const html = render(answer({ lost: true }));
    expect(html).toContain(LOST_HEADING);
    expect(html).toContain("Try again");
  });
});

describe("an answer that is the fixed help", () => {
  test("shows the numbers in both choices for answers with no lookup, and no Try again", () => {
    for (const uncheckedAnswers of ["withhold", "show"] as const) {
      const html = renderToStaticMarkup(
        createElement(AnswerColumn, {
          answer: answer({ refusal: refusalOfBody(HELP_BODY) ?? "dropped" }),
          prompt: "A synthetic question.",
          catalog: null,
          uncheckedAnswers,
          onRetry: () => undefined,
        }),
      );
      expect(html).toContain('href="tel:143"');
      expect(html).not.toContain("Try again");
    }
  });

  test("only TwinLLM's own help text passes under its code", () => {
    expect(refusalOfBody({ ...HELP_BODY, error: "Any other text." })).toBeNull();
  });
});
