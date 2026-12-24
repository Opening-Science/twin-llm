import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CHAMBERS_TOGGLE } from "./live/live-copy";
import { ViewFace, type ViewFaceToolbar } from "./view-face";
import {
  VIEW_ANATOMY,
  VIEW_BACK,
  VIEW_LIVE,
  VIEW_MOVEMENT,
  VIEW_RESET,
  VIEW_TURN,
} from "./view-face-copy";

const nothing = () => undefined;
const BASE: ViewFaceToolbar = { autoRotate: true, onToggleRotate: nothing };

const render = (toolbar: Partial<ViewFaceToolbar> = {}, anatomy?: string) =>
  renderToStaticMarkup(
    createElement(ViewFace, {
      id: "view",
      onClose: nothing,
      toolbar: { ...BASE, ...toolbar },
      onReset: nothing,
      onZoom: nothing,
      anatomy: anatomy ? createElement("p", null, anatomy) : undefined,
    }),
  );

describe("ViewFace", () => {
  test("has a back button, zoom, a turn switch and Back to the start at the top", () => {
    const html = render();
    expect(html).toContain('id="view"');
    expect(html).toContain(`aria-label="${VIEW_BACK}"`);
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toMatch(new RegExp(`role="switch"[^>]*checked=""[^>]*/>${VIEW_TURN}`));
    expect(html).toContain(VIEW_RESET);
  });

  test("the turn switch is off while the body stands still", () => {
    expect(render({ autoRotate: false })).not.toContain('checked=""');
  });

  test("offers Landmarks only for a scan", () => {
    expect(render()).not.toContain("Landmarks");
    const html = render({ landmarks: { shown: true, onToggle: nothing } });
    expect(html).toMatch(/aria-pressed="true"[^>]*>Landmarks/);
  });

  test("sections stay folded, and only those with something in them show", () => {
    const empty = render();
    expect(empty).not.toContain(VIEW_LIVE);
    expect(empty).not.toContain(VIEW_MOVEMENT);
    expect(empty).not.toContain(VIEW_ANATOMY);
    const html = render(
      {
        heartChambers: { on: false, onToggle: nothing },
        motion: {
          clip: null,
          clips: ["walk", "run"],
          onSelect: nothing,
          unavailable: "Motion is off with reduced motion.",
          tempo: 120,
          onTempo: nothing,
          dayLines: null,
        },
      },
      "Layers",
    );
    for (const title of [VIEW_LIVE, VIEW_MOVEMENT, VIEW_ANATOMY]) {
      expect(html).toContain(`<summary>${title}</summary>`);
    }
    expect(html).not.toContain("<details open");
    expect(html).toContain(CHAMBERS_TOGGLE);
    expect(html).toContain("Layers");
    // A clip that cannot play says why, beside the grey chips, not only in a title.
    expect(html).toMatch(/disabled=""[^>]*title="Motion is off with reduced motion."/);
    expect(html).toContain('<p class="text-muted-foreground text-xs">Motion is off');
  });
});
