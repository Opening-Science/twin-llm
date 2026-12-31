import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { focusHighlights, TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";

import { AnatomyControls } from "./anatomy/anatomy-controls";
import { anatomyReducer, initialAnatomyState } from "./anatomy/anatomy-state";
import { viewButton } from "./anatomy/body-view-switch";
import { atlasForOrgan, litOrgan } from "./body-slices";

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

describe("focus on the switch as the view changes", () => {
  const button = (shown: boolean) =>
    ({ getClientRects: () => (shown ? [{}] : []) }) as unknown as HTMLElement;
  const page = (buttons: readonly HTMLElement[]) =>
    ({ querySelectorAll: () => buttons }) as unknown as ParentNode;

  test("goes to the button in sight, not to the hidden view's own", () => {
    const [hidden, seen] = [button(false), button(true)];
    expect(viewButton(page([hidden, seen]), "slices")).toBe(seen);
    expect(viewButton(page([hidden]), "slices")).toBeNull();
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

describe("an organ picked in Slices, on an atlas of whole systems", () => {
  const all = { bodyparts3d: true, "hra-f": true, "hra-m": true };
  const systems = {
    ...initialAnatomyState,
    atlasId: "bodyparts3d",
    installed: all,
    atlasChosen: false,
  } as const;

  test("turns to the atlas with single organs", () => {
    expect(atlasForOrgan(systems, "liver", "hra-m")).toBe("hra-m");
  });

  test("stays without an organ, without that atlas, or on one chosen by hand", () => {
    expect(atlasForOrgan(systems, null, "hra-m")).toBeNull();
    const without = { ...systems, installed: { ...all, "hra-m": false } };
    expect(atlasForOrgan(without, "liver", "hra-m")).toBeNull();
    expect(atlasForOrgan({ ...systems, atlasChosen: true }, "liver", "hra-m")).toBeNull();
    expect(atlasForOrgan({ ...systems, atlasId: "hra-m" }, "liver", "hra-m")).toBeNull();
  });

  test("the liver alone is lit there, not all of digestion", () => {
    const highlights = focusHighlights("liver");
    const lit = anatomyReducer(systems, {
      type: "highlight",
      highlight: highlights.bodyparts3d,
      from: { id: "pick:liver", label: "Picked: Liver", highlights },
    });
    const moved = anatomyReducer(lit, { type: "atlas", atlasId: "hra-m", chosen: false });
    expect(moved.highlight).toEqual({ kind: "groups", ids: ["liver"] });
    expect(litOrgan(moved.highlight)).toBe("liver");
  });
});
