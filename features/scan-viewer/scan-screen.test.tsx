import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { parseManifest } from "./manifest";
import { phantomManifest } from "./phantom";
import { ScanScreen } from "./scan-screen";
import {
  DEFAULT_CREDIT,
  MODE_LIKELY,
  MODE_MAYBE,
  MODE_NOT_LISTED,
  NO_SCAN_HEADING,
  preparedNote,
  RESEARCH_ONLY,
} from "./scan-viewer-copy";
import { ScreenModeBar } from "./screen-mode-bar";

const manifest = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest;
})();

const html = (s: string) => s.replaceAll("&#x27;", "'");

describe("scans page", () => {
  test("says no scan is installed when the folder is missing", () => {
    const out = renderToStaticMarkup(
      createElement(ScanScreen, { list: { state: "missing" }, chosen: null }),
    );
    expect(out).toContain(NO_SCAN_HEADING);
  });

  test("shows a broken scan as a plain message", () => {
    const out = html(
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: {
            state: "ready",
            scans: [{ id: "x", ok: false, reason: "manifest.json is not valid JSON" }],
          },
          chosen: null,
        }),
      ),
    );
    expect(out).toContain("could not be read (manifest.json is not valid JSON)");
  });

  test("shows sizes, who made each outline, the prepared-pictures note and the credit", () => {
    const out = html(
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: { state: "ready", scans: [{ id: manifest.id, ok: true, manifest }] },
          chosen: null,
        }),
      ),
    );
    expect(out).toContain("1,721 ml");
    expect(out).toContain("Cut off by the edge of the scan (top)");
    expect(out).not.toContain(">0 ml<");
    // The right kidney is not in this scan: never cut off, never 0 ml.
    expect(out).toContain(">Not in this scan<");
    expect(out.match(/Cut off by the edge/g)?.length).toBe(1);
    expect(out).toContain("Outline from the dataset");
    expect(out).toContain(
      "Outline drawn by a model (pilot U-Net), not checked by a person",
    );
    expect(out).toContain(preparedNote([5]));
    expect(out).toContain("about every 5 mm");
    expect(out).toContain(RESEARCH_ONLY);
    expect(out).toContain(DEFAULT_CREDIT.replace(/\.$/, ""));
    expect(out).toContain('src="/api/scans/phantom-1/axial/001.webp"');
  });
});

describe("screen-mode bar", () => {
  test("shows nothing where the screen cannot have the mode", () => {
    expect(
      renderToStaticMarkup(
        createElement(ScreenModeBar, { initialOffer: { kind: "none" } }),
      ),
    ).toBe("");
  });

  test("inside the app: a same-window link to Display settings and the steps", () => {
    const out = renderToStaticMarkup(
      createElement(ScreenModeBar, { initialOffer: { kind: "app", likely: true } }),
    );
    expect(out).toContain('href="twinllm-app:display-settings"');
    expect(out).not.toContain("target=");
    expect(out).toContain(MODE_LIKELY);
    expect(out).toContain(MODE_NOT_LISTED);
  });

  test("in a Mac browser: the steps only, with the softer wording", () => {
    const out = renderToStaticMarkup(
      createElement(ScreenModeBar, { initialOffer: { kind: "steps", likely: false } }),
    );
    expect(out).not.toContain("twinllm-app:");
    expect(out).toContain(MODE_MAYBE);
  });
});

describe("?organ= from the twin", () => {
  test("selects the organ with that twin key; an unknown key selects nothing", () => {
    const render = (organ: string | null) =>
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: { state: "ready", scans: [{ id: manifest.id, ok: true, manifest }] },
          chosen: null,
          organ,
        }),
      );
    const pressedOrgan = 'aria-pressed="true" class="flex w-full';
    expect(render("liver")).toContain(pressedOrgan);
    expect(render("brain")).not.toContain(pressedOrgan);
  });
});
