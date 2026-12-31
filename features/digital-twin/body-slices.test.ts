import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { focusHighlights, TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";

import { AnatomyControls } from "./anatomy/anatomy-controls";
import { initialAnatomyState } from "./anatomy/anatomy-state";
import { litOrgan } from "./body-slices";

const top = (onSlices?: () => void) =>
  renderToStaticMarkup(
    createElement(AnatomyControls, {
      state: initialAnatomyState,
      installed: { bodyparts3d: true, "hra-f": true, "hra-m": true },
      dispatch: () => undefined,
      onInteract: () => undefined,
      twoStop: true,
      part: "top",
      onSlices,
    }),
  );

describe("the switch on Body", () => {
  test("offers Slices beside Body and Organs only where the page has slices", () => {
    const html = top(() => undefined);
    expect(html).toContain('aria-label="Body, organs or slices"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>Slices</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Body</);
    expect(top()).toContain('aria-label="Body or organs"');
    expect(top()).not.toContain("Slices");
  });
});

describe("the organ that goes along to Slices", () => {
  test("is the one lit on the body, the whole brain included", () => {
    for (const organ of TWIN_FOCUS_ORGANS) {
      expect(litOrgan(focusHighlights(organ).hra)).toBe(organ);
    }
  });

  test("is none for nothing, a whole system or a part Slices has no name for", () => {
    expect(litOrgan(null)).toBeNull();
    expect(litOrgan({ kind: "system", ids: ["digestive"] })).toBeNull();
    expect(litOrgan({ kind: "groups", ids: ["spleen"] })).toBeNull();
  });
});
