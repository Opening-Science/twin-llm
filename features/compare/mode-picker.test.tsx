import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ModelChoice } from "./mode-picker";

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
