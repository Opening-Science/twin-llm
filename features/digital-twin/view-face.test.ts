import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { type ViewSection, ViewFace, type ViewFaceToolbar } from "./view-face";
import {
  liveState,
  movementState,
  VIEW_ANATOMY,
  VIEW_BACK,
  VIEW_ESCAPE_KEY,
  VIEW_LIVE,
  VIEW_MOVEMENT,
  VIEW_RESET,
  VIEW_RESET_KEY,
  VIEW_TURN,
} from "./view-face-copy";
import type { ViewPlacement } from "./view-keys";

const nothing = () => undefined;
const BASE: ViewFaceToolbar = { autoRotate: true, onToggleRotate: nothing };
const MOTION = {
  clip: null,
  clips: ["walk", "run"],
  onSelect: nothing,
  unavailable: null,
  tempo: 120,
  onTempo: nothing,
  dayLines: null,
} as const;

const render = (
  toolbar: Partial<ViewFaceToolbar> = {},
  options: Readonly<{
    anatomy?: string;
    placement?: ViewPlacement;
    overlays?: string;
    open?: readonly ViewSection[];
  }> = {},
) =>
  renderToStaticMarkup(
    createElement(ViewFace, {
      id: "view",
      onClose: nothing,
      toolbar: { ...BASE, ...toolbar },
      onReset: nothing,
      onZoom: nothing,
      anatomy: options.anatomy ? createElement("p", null, options.anatomy) : undefined,
      placement: options.placement ?? "turn",
      sections: new Set(options.open ?? []),
      onToggleSection: nothing,
      overlays: options.overlays ? createElement("p", null, options.overlays) : undefined,
    }),
  );

describe("ViewFace", () => {
  test("in the panel: ‹ View with Esc, zoom − then +, a switch, Back to the start with R", () => {
    const html = render();
    expect(html).toContain('id="view"');
    expect(html).toContain(`aria-label="${VIEW_BACK}"`);
    expect(html).toContain(`>${VIEW_ESCAPE_KEY}</kbd>`);
    expect(html.indexOf('aria-label="Zoom out"')).toBeLessThan(
      html.indexOf('aria-label="Zoom in"'),
    );
    expect(html).toContain(`role="switch" aria-checked="true" aria-label="${VIEW_TURN}"`);
    expect(html).toContain(`<span>${VIEW_RESET}</span>`);
    expect(html).toContain(`>${VIEW_RESET_KEY}</kbd>`);
  });

  test("in a chat card, where R does nothing: Esc is shown, R is not", () => {
    const html = render({}, { placement: "over" });
    expect(html).toContain(`<span>${VIEW_RESET}</span>`);
    expect(html).toContain(`>${VIEW_ESCAPE_KEY}</kbd>`);
    expect(html).not.toContain(`>${VIEW_RESET_KEY}</kbd>`);
  });

  test("in the phone's sheet: no ‹ row and no keys; Back to the start is a whole button", () => {
    const html = render({}, { placement: "sheet" });
    expect(html).not.toContain(VIEW_BACK);
    expect(html).not.toContain("<kbd");
    expect(html).toContain(`twin-view-whole`);
  });

  test("the turn switch is off while the body stands still", () => {
    expect(render({ autoRotate: false })).toContain(
      `role="switch" aria-checked="false" aria-label="${VIEW_TURN}"`,
    );
  });

  test("offers Landmarks only for a scan, as a switch", () => {
    expect(render()).not.toContain("Landmarks");
    expect(render({ landmarks: { shown: true, onToggle: nothing } })).toContain(
      'role="switch" aria-checked="true" aria-label="Landmarks"',
    );
  });

  test("Live, Movement and Anatomy are folded rows with their state on the right", () => {
    expect(render()).not.toContain(VIEW_LIVE);
    const html = render(
      { heartChambers: { on: false, onToggle: nothing }, motion: MOTION },
      { anatomy: "Layers" },
    );
    for (const title of [VIEW_LIVE, VIEW_MOVEMENT, VIEW_ANATOMY]) {
      expect(html).toMatch(
        new RegExp(`aria-expanded="false"[^>]*><span>${title}</span>`),
      );
    }
    expect(html).toContain("Heartbeat off");
    expect(html).toContain("Still");
    // Folded: what is inside is not drawn.
    expect(html).not.toContain("Layers");
    expect(html).not.toContain(">Walk<");
  });

  test("a scan's overlay boxes give Anatomy a row even without the atlas", () => {
    const html = render({}, { overlays: "Markers" });
    expect(html).toMatch(new RegExp(`<span>${VIEW_ANATOMY}</span>`));
    expect(html).not.toContain("Markers");
  });

  test("open sections come from the page, so they stay open when View reopens", () => {
    const html = render({}, { anatomy: "Layers", open: ["anatomy"] });
    expect(html).toMatch(
      new RegExp(
        `aria-expanded="true"[^>]*><span class="font-medium">${VIEW_ANATOMY}</span>`,
      ),
    );
    expect(html).toContain("Layers");
  });

  test("names View once: no labelled region beside the button and the heading", () => {
    expect(render()).not.toContain('aria-label="View"');
  });

  test("the row states", () => {
    expect(liveState(null)).toBe("Heartbeat off");
    expect(liveState("hr")).toBe("Heartbeat on");
    expect(liveState("glucose")).toBe("Glucose on");
    expect(movementState(null)).toBe("Still");
    expect(movementState("walk")).toBe("Walk");
  });
});
