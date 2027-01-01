import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AnswerColumn, FAILED_HEADING, LOST_HEADING } from "./answer-column";
import { CHANGE_MODEL, type ModelChoices } from "./change-model";
import {
  ChangeModelForm,
  focusOpenChoice,
  mayAsk,
  openFocusId,
} from "./change-model-picker";
import { READS_IMAGES } from "./chat-modes";
import type { AnswerState } from "./conversation";

/** Synthetic answers only; no person's data. */

const CHOICES: ModelChoices = {
  current: "qwen3:4b",
  label: "Model",
  choices: [
    { id: "qwen3:4b", name: "Qwen3 4B", note: null, readsImages: false },
    { id: "qwen3:8b", name: "Qwen3 8B", note: "already answering", readsImages: false },
    { id: "llama3:8b", name: "Llama 3 8B", note: null, readsImages: true },
  ],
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

const render = (each: AnswerState, choices: ModelChoices | null = CHOICES) =>
  renderToStaticMarkup(
    createElement(AnswerColumn, {
      answer: each,
      prompt: "How did synthetic subject 29bbf012 sleep?",
      catalog: null,
      uncheckedAnswers: "show",
      onRetry: () => undefined,
      modelChoices: choices,
      onChangeModel: () => undefined,
    }),
  );

describe("Ask", () => {
  test("runs only for another model that can be chosen", () => {
    expect(mayAsk(CHOICES, "llama3:8b")).toBe(true);
    expect(mayAsk(CHOICES, "qwen3:4b")).toBe(false);
    expect(mayAsk(CHOICES, "qwen3:8b")).toBe(false);
    expect(mayAsk(CHOICES, "not-listed")).toBe(false);
  });
});

describe("a model that reads images", () => {
  test("says so in words under its name, and the others do not", () => {
    const html = renderToStaticMarkup(
      createElement(ChangeModelForm, {
        choices: CHOICES,
        picked: "qwen3:4b",
        headingId: "heading",
        onPick: () => undefined,
        onSubmit: () => undefined,
      }),
    );
    expect(html.split(READS_IMAGES).length - 1).toBe(1);
    expect(html).toMatch(new RegExp(`Llama 3 8B<span[^>]*>${READS_IMAGES}</span>`));
  });
});

describe("Change model beside Try again", () => {
  test("on an answer that failed, was refused or was stopped", () => {
    for (const each of [
      answer(),
      answer({ refusal: "Not here." }),
      answer({ stopped: true }),
    ]) {
      const html = render(each);
      expect(html).toContain("Try again");
      expect(html).toContain(`>${CHANGE_MODEL}</button>`);
      expect(html).toContain('aria-haspopup="dialog"');
    }
  });

  test("the buttons sit outside the alert, so it reads only the notice", () => {
    const html = render(answer());
    const alert = /<div role="alert"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "";
    expect(alert).toContain(FAILED_HEADING);
    expect(alert).not.toContain("Try again");
  });

  test("not on a lost connection, nor when the column offers no choices", () => {
    const lost = render(answer({ lost: true }));
    expect(lost).toContain(LOST_HEADING);
    expect(lost).not.toContain(CHANGE_MODEL);
    expect(render(answer(), null)).not.toContain(CHANGE_MODEL);
  });
});

const renderForm = (picked: string) =>
  renderToStaticMarkup(
    createElement(ChangeModelForm, {
      choices: CHOICES,
      picked,
      headingId: "change-model-heading",
      onPick: () => undefined,
      onSubmit: () => undefined,
    }),
  );

describe("the open Change model panel", () => {
  test("lists the column's models as radios, its own model chosen, no native select", () => {
    const html = renderForm("qwen3:4b");
    expect(html).not.toContain("<select");
    expect(html).toContain('id="change-model-heading"');
    expect(html.match(/type="radio"/g)?.length).toBe(3);
    expect(html).toMatch(
      /<input type="radio"[^>]*checked=""[^>]*\/><span[^>]*>Qwen3 4B</,
    );
  });

  test("a model already answering stays listed, disabled, with its note", () => {
    expect(renderForm("qwen3:4b")).toMatch(
      /<input type="radio"[^>]*disabled=""[^>]*\/><span[^>]*>Qwen3 8B, already answering</,
    );
  });

  test("Ask waits until another model that can be chosen is picked", () => {
    const ask = (html: string) =>
      html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
    // The attribute, not the class: the button's class names its disabled look.
    expect(ask(renderForm("qwen3:4b"))).toContain('disabled=""');
    expect(ask(renderForm("llama3:8b"))).not.toContain('disabled=""');
  });
});

describe("the focus when Change model opens", () => {
  test("goes to the column's own model, not the first in the list", () => {
    expect(openFocusId({ ...CHOICES, current: "llama3:8b" })).toBe("llama3:8b");
    expect(openFocusId(CHOICES)).toBe("qwen3:4b");
  });

  test("falls back to the first model that can be chosen, or none", () => {
    expect(openFocusId({ ...CHOICES, current: "qwen3:8b" })).toBe("qwen3:4b");
    expect(openFocusId({ ...CHOICES, current: "not-listed" })).toBe("qwen3:4b");
    expect(
      openFocusId({
        current: "qwen3:8b",
        label: "Model",
        choices: [
          {
            id: "qwen3:8b",
            name: "Qwen3 8B",
            note: "already answering",
            readsImages: false,
          },
        ],
      }),
    ).toBeNull();
  });

  test("each radio carries its model id, which the panel finds it by", () => {
    const html = renderForm("qwen3:4b");
    for (const id of ["qwen3:4b", "qwen3:8b", "llama3:8b"])
      expect(html).toContain(`value="${id}"`);
  });
  test("focuses without scrolling, then scrolls a frame later, once the panel is placed", () => {
    const calls: string[] = [];
    const radio = (value: string) => ({
      value,
      focus: (options?: FocusOptions) => {
        calls.push(`focus ${value} preventScroll=${String(options?.preventScroll)}`);
      },
      scrollIntoView: (options?: ScrollIntoViewOptions) => {
        calls.push(`scroll ${value} ${String(options?.block)}`);
      },
    });
    const frames: (() => void)[] = [];
    const focused = focusOpenChoice(
      [radio("qwen3:4b"), radio("llama3:8b")],
      "llama3:8b",
      (run) => {
        frames.push(run);
      },
    );
    expect(focused).toBe(true);
    expect(calls).toEqual(["focus llama3:8b preventScroll=true"]);
    for (const run of frames) run();
    expect(calls).toEqual([
      "focus llama3:8b preventScroll=true",
      "scroll llama3:8b nearest",
    ]);
  });

  test("leaves the focus to Radix when no model can take it", () => {
    const frames: (() => void)[] = [];
    expect(focusOpenChoice([], null, (run) => frames.push(run))).toBe(false);
    expect(frames).toHaveLength(0);
  });
});
