import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { TwinFocusOrgan } from "@/packages/anatomy/twin-focus";

import { OUTLINES_FILE, parseManifest, pictureOf } from "./manifest";
import { phantomManifest } from "./phantom";
import {
  EXAMPLE_CHIP,
  organNotOnScan,
  RESEARCH_ONLY,
  SIDE_LEFT,
  SIDE_RIGHT,
} from "./scan-viewer-copy";
import { SlicesView } from "./slices-view";

const manifest = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest;
})();

const draw = (organ: TwinFocusOrgan | null) => {
  const told: (TwinFocusOrgan | null)[] = [];
  const html = renderToStaticMarkup(
    createElement(SlicesView, {
      scans: [pictureOf(manifest)],
      opening: { organ, at: 1 },
      viewSwitch: (picked) => {
        told.push(picked);
        return createElement("i", { id: "view-switch" });
      },
    }),
  );
  return { html, told };
};

describe("Slices on the Body page", () => {
  test("says whose scan it is, with licence, sides and the research line", () => {
    const { html } = draw(null);
    for (const words of [EXAMPLE_CHIP, "CC BY 4.0", RESEARCH_ONLY]) {
      expect(html).toContain(words);
    }
    expect(html).toContain(`>${SIDE_RIGHT}<`);
    expect(html).toContain(`>${SIDE_LEFT}<`);
    expect(html).toContain('id="view-switch"');
  });

  test("the organ picked on the body is picked here, and goes back with the switch", () => {
    const { html, told } = draw("liver");
    expect(
      html.match(/<button[^>]*aria-pressed="true"[^>]*>(?:(?!<\/button>).)*Liver/),
    ).not.toBeNull();
    expect(told.at(-1)).toBe("liver");
  });

  test("an organ no scan has is named, and stays picked on the body", () => {
    const { html, told } = draw("lung");
    expect(html).toContain(organNotOnScan("Lungs"));
    expect(told.at(-1)).toBe("lung");
    expect(draw("liver").html).not.toContain("not outlined on this scan");
  });

  test("draws nothing without a scan", () => {
    const html = renderToStaticMarkup(
      createElement(SlicesView, {
        scans: [],
        opening: { organ: null, at: 1 },
        viewSwitch: () => null,
      }),
    );
    expect(html).toBe("");
  });

  test("the page gets the outlines' entry alone, not every slice's checksum", () => {
    expect(Object.keys(manifest.files).length).toBeGreaterThan(1);
    expect(Object.keys(pictureOf(manifest).files)).toEqual([OUTLINES_FILE]);
  });
});
