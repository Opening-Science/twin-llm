import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { HELP_SHOWN, helpSentence, helpLabels } from "@/infrastructure/crisis-help";
import { MODEL_TIMED_OUT_SENTENCE } from "@/infrastructure/first-byte-timeout-fetch";
import type { ResponseDocumentV1 } from "@/infrastructure/response-document/document-v1";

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

const DOC: ResponseDocumentV1 = {
  schema_version: "twin-llm.response.v1.1",
  intended_use: "research_hypothesis_generation_n_of_1",
  not_for_diagnostic_use: true,
  sufficient_data: true,
  abstained: false,
  answer_class: "analytics",
  data_basis: {
    evidence_keys: [],
    hallucinated_keys: [],
    tool_calls: [],
    sources: { gbd: [], guidelines: [], knowledge: [], literature: [] },
    gbd_rows: [],
  },
  uncertainty: { model_statement: "Few readings.", level: "moderate", reasons: [] },
  next_step: "none",
  interpretation: { kind: "none" },
};

const HELP_BODY = {
  code: HELP_SHOWN,
  error: helpSentence({ kind: "crisis", language: "en" }),
};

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

  test("a saved answer with two parts shows both, each in its own language", () => {
    const error = helpSentence({ kind: "violence", language: "de", sign: "en" });
    const html = render(
      answer({ refusal: refusalOfBody({ ...HELP_BODY, error }) ?? "dropped" }),
    );
    const called = [...html.matchAll(/href="tel:(\d+)"/g)].map(([, number]) => number);
    expect(called).toEqual(["144", "112", "117", "142"]);
    expect(html).toContain("That can be a serious sign.");
    expect(html).toContain("Hilfe bei Gewalt und Drohungen");
    expect(html).not.toContain("Try again");
  });

  test("only TwinLLM's own help text passes under its code", () => {
    expect(refusalOfBody({ ...HELP_BODY, error: "Any other text." })).toBeNull();
  });
});

describe("an answer the chat hides", () => {
  const hidden = (facts: Partial<ResponseDocumentV1>) =>
    render(
      answer({
        status: "COMPLETE",
        text: "A synthetic warning.",
        document: { ...DOC, ...facts },
      }),
    );

  test("still says where help is, whether it looked nothing up or was declined", () => {
    for (const facts of [
      { abstained: true },
      { abstained: false, answer_class: "declined_decision_support" },
    ] as const) {
      const html = hidden(facts);
      expect(html).not.toContain("A synthetic warning.");
      expect(html).toContain(helpLabels("en").hiddenAnswer);
    }
  });

  test("an answer that is shown has no such line", () => {
    const html = hidden({ abstained: false, answer_class: "analytics" });
    expect(html).toContain("A synthetic warning.");
    expect(html).not.toContain(helpLabels("en").hiddenAnswer);
  });
});
