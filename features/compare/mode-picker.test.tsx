import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  choicePicks,
  INLINE_CHOICES_MAX,
  movesChoice,
  ModelChoice,
  ModelFacePanel,
  OpenFace,
} from "./mode-picker";

/** Synthetic model names only. */

const CHOICES = [
  { id: "qwen3:4b", name: "Qwen3 4B", reason: null },
  { id: "qwen3:8b", name: "Qwen3 8B", reason: null },
  {
    id: "llama3:8b",
    name: "Llama 3 8B",
    reason: "Not on this machine, so not for incognito chats.",
  },
] as const;

const render = (over: Partial<Parameters<typeof ModelChoice>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ModelChoice, {
      label: "Model for Sleep",
      value: "qwen3:8b",
      choices: CHOICES,
      onPick: () => undefined,
      ...over,
    }),
  );

describe("a specialist's model inside the mode panel", () => {
  test("is a button naming the current model, with no native select", () => {
    const html = render();
    expect(html).not.toContain("<select");
    expect(html).toContain('aria-label="Model for Sleep: Qwen3 8B"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('type="radio"');
  });

  test("opens as a list of radios inside the panel, the current one checked", () => {
    const html = render({ defaultOpen: true });
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("<fieldset");
    expect(html.match(/type="radio"/g)?.length).toBe(3);
    expect(html).toMatch(
      /<input type="radio"[^>]*checked=""[^>]*\/><span[^>]*><span[^>]*>Qwen3 8B</,
    );
  });

  test("a model that cannot be used stays listed, disabled, with the reason", () => {
    const html = render({ defaultOpen: true });
    expect(html).toMatch(
      /<input type="radio"[^>]*disabled=""[^>]*\/><span[^>]*><span[^>]*>Llama 3 8B</,
    );
    expect(html).toContain("Not on this machine, so not for incognito chats.");
  });

  test("names the gap when the specialist has no model", () => {
    expect(render({ value: null })).toContain('aria-label="Model for Sleep: No model"');
  });
});

const MANY = Array.from({ length: INLINE_CHOICES_MAX + 1 }, (_, i) => ({
  id: `synthetic-model-${i}`,
  name: `Synthetic model ${i}`,
  reason: null,
}));

describe("a long model list opens the panel's second face", () => {
  test("inside the panel, more than five models make the button open the face", () => {
    const html = renderToStaticMarkup(
      createElement(
        OpenFace,
        { value: () => undefined },
        createElement(ModelChoice, {
          label: "Model for Sleep",
          value: "synthetic-model-2",
          choices: MANY,
          onPick: () => undefined,
          defaultOpen: true,
        }),
      ),
    );
    expect(html).toContain(
      'aria-label="Model for Sleep: Synthetic model 2, choose from 6 models"',
    );
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain("aria-expanded");
    // Back finds this button again by its key: it is drawn anew, with a new id.
    expect(html).toContain('data-model-choice="Model for Sleep"');
  });

  test("the face has Back, the specialist's name and every model as a radio", () => {
    const html = renderToStaticMarkup(
      createElement(ModelFacePanel, {
        face: {
          label: "Model for Sleep",
          opener: "compare agent:sleep 0",
          value: "synthetic-model-2",
          choices: MANY,
          onPick: () => undefined,
        },
        onBack: () => undefined,
      }),
    );
    expect(html).toContain(">Back</button>");
    expect(html).toContain("Model for Sleep");
    expect(html.match(/type="radio"/g)?.length).toBe(6);
    expect(html).not.toContain("<select");
  });
});

describe("choosing a model from the keyboard", () => {
  test("the arrow keys only move through the models; they never pick one", () => {
    for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]) {
      expect(movesChoice(key)).toBe(true);
      expect(choicePicks({ type: "key", key })).toBe(false);
    }
    // The change the browser fires for each arrow step only moves.
    expect(choicePicks({ type: "change", byArrow: true })).toBe(false);
    for (const key of ["Tab", "Escape"])
      expect(choicePicks({ type: "key", key })).toBe(false);
  });

  test("Enter, Space and a real click or tap pick the model", () => {
    expect(choicePicks({ type: "key", key: "Enter" })).toBe(true);
    expect(choicePicks({ type: "key", key: " " })).toBe(true);
    // A click or tap on the row changes the radio without an arrow.
    expect(choicePicks({ type: "change", byArrow: false })).toBe(true);
    expect(movesChoice("Enter")).toBe(false);
  });

  test("each model button has its own key, so the focus returns to the right one", () => {
    const html = render({ opener: "compare agent:sleep 1" });
    expect(html).toContain('data-model-choice="compare agent:sleep 1"');
    expect(html).toContain('aria-label="Model for Sleep: Qwen3 8B"');
  });
});
