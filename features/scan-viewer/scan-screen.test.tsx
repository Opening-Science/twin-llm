import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { parseManifest } from "./manifest";
import { loadOf, outlinesNote, readOutlines, sliceNote } from "./scan-files";
import { partlyShown } from "./scan-view-state";
import { ScanPanel } from "./scan-panel";
import { ScanPicture } from "./scan-picture";
import { ScanViewer } from "./scan-viewer";
import { useScan } from "./use-scan";
import { phantomManifest } from "./phantom";
import { ScanScreen, ScansOffScreen } from "./scan-screen";
import {
  DEFAULT_CREDIT,
  EXAMPLE_CHIP,
  exampleChipSource,
  OUTLINE_FROM_DATASET,
  RESEARCH_ONLY as RESEARCH,
  SCAN_IN_3D_LABEL,
  SCAN_INTRO,
  SCAN_TITLE,
  scanLabel,
  SIDE_NOTE,
  sliceCount,
  sliceDistance,
  VIEW_BACK,
  VIEW_BUTTON,
  VOLUMES_HEADING,
  MODE_LIKELY,
  MODE_MAYBE,
  MODE_NOT_LISTED,
  NO_SCAN_HEADING,
  ORGAN_LINKS_LABEL,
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

  test("keeps the screen mode on the page when the scan cannot be read", () => {
    const out = html(
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: {
            state: "ready",
            scans: [{ id: "x", ok: false, reason: "manifest.json is not valid JSON" }],
          },
          chosen: null,
          modeOffer: { kind: "steps", likely: false },
        }),
      ),
    );
    expect(out).toContain('aria-label="Medical imaging mode"');
    expect(out).toContain(MODE_MAYBE);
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

describe("while CT scans are off", () => {
  test("the page says so, points to Settings and shows no scan", () => {
    const out = renderToStaticMarkup(createElement(ScansOffScreen));
    expect(out).toContain("CT scans are off");
    expect(out).toContain("The scans stay on this machine.");
    expect(out).toContain('href="/customize/settings"');
    expect(out).not.toContain("/api/scans/");
    expect(out).not.toContain(NO_SCAN_HEADING);
  });
});

describe("a slice that is not shown", () => {
  const note = (status: number) => sliceNote(loadOf({ status, ok: status === 200 }));

  test("in a page left open, one refused by the switch says that CT scans are off", () => {
    expect(note(403)).toBe("CT scans are switched off in Settings.");
    expect(note(403)).not.toContain("still work");
    expect(outlinesNote(loadOf({ status: 403, ok: false }))).toBe(note(403));
  });

  test("a bad checksum and a missing file keep their own words", () => {
    expect(note(409)).toContain("does not match its checksum");
    expect(note(404)).toContain("could not be loaded");
    expect(note(200)).toBeNull();
  });
});

describe("reading the outlines", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  const answer = (make: () => Promise<Response>) => {
    const asked: string[] = [];
    globalThis.fetch = ((url: string) => {
      asked.push(url);
      return make();
    }) as unknown as typeof fetch;
    return asked;
  };
  const outlines = {
    axial: {
      "1": {
        liver: [
          [
            [0, 0],
            [4, 0],
            [4, 4],
          ],
        ],
      },
    },
  };

  test("asks this app for the scan's own file and hands the outlines over", async () => {
    const asked = answer(async () => Response.json(outlines));
    expect(await readOutlines("phantom-1")).toEqual({
      load: "ok",
      outlines,
    } as unknown as Awaited<ReturnType<typeof readOutlines>>);
    expect(asked).toEqual(["/api/scans/phantom-1/outlines.json"]);
  });

  test("gives none, and says why, when refused, malformed or out of reach", async () => {
    const cases: [() => Promise<Response>, string][] = [
      [async () => new Response(null, { status: 403 }), "off"],
      [async () => new Response(null, { status: 409 }), "mismatch"],
      [async () => new Response(null, { status: 404 }), "missing"],
      [async () => Response.json({ axial: "no" }), "missing"],
      [async () => new Response("not json"), "missing"],
      [() => Promise.reject(new Error("offline")), "missing"],
    ];
    for (const [make, load] of cases) {
      answer(make);
      expect(await readOutlines("phantom-1")).toEqual({
        load,
        outlines: null,
      } as Awaited<ReturnType<typeof readOutlines>>);
    }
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

describe("the redesigned page (drawing 4-scan-page)", () => {
  const render = (m = manifest) =>
    html(
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: { state: "ready", scans: [{ id: m.id, ok: true, manifest: m }] },
          chosen: null,
        }),
      ),
    );

  test("says it is an example from open data, kept apart from the person's numbers", () => {
    const out = render();
    expect(out).toContain(EXAMPLE_CHIP);
    expect(out).toContain(SCAN_INTRO);
    expect(SCAN_INTRO).toContain("another person's scan");
    expect(out).toContain(RESEARCH);
  });

  test("names the scan's licence on the chip, outside the Source fold", () => {
    const out = render();
    expect(out).toContain(exampleChipSource("CC BY 4.0"));
    expect(out.indexOf("open data, CC BY 4.0")).toBeLessThan(out.indexOf("<details"));
    // A scan that cannot be read is still another person's open data.
    expect(exampleChipSource(null)).toBe("open data");
  });

  test("keeps the research-only line in sight with View open", () => {
    const out = html(
      renderToStaticMarkup(
        createElement(ScanViewer, { manifest, viewOpenAtStart: true }),
      ),
    );
    // View's face is drawn in place of the organs...
    expect(out).toContain(`aria-label="${VIEW_BACK}"`);
    expect(out).toContain('aria-expanded="true"');
    expect(out).not.toContain(VOLUMES_HEADING);
    // ...and the line still shows.
    expect(out).toContain(RESEARCH);
  });

  test("links its organs to the demo body, never the viewer's own", () => {
    const out = html(
      renderToStaticMarkup(
        createElement(ScanScreen, {
          list: { state: "ready", scans: [{ id: manifest.id, ok: true, manifest }] },
          chosen: null,
          demoOrganHrefs: {
            liver: "/digital-twin?focus=liver&subject=demo",
            heart: "/digital-twin?focus=heart&subject=demo",
          },
        }),
      ),
    );
    expect(out).toContain(ORGAN_LINKS_LABEL);
    expect(ORGAN_LINKS_LABEL).toContain("demo body");
    expect(out).toContain('href="/digital-twin?focus=liver&amp;subject=demo">Liver</a>');
    expect(out).toContain('href="/digital-twin?focus=heart&amp;subject=demo">Heart</a>');
    // Under the scan, after the research-only line in the panel.
    expect(out.indexOf(ORGAN_LINKS_LABEL)).toBeGreaterThan(out.indexOf(RESEARCH));
    // 44 px high on touch screens, as the design system asks of anything tapped.
    expect(out.match(/pointer-coarse:min-h-11"[^>]*>(Liver|Heart)<\/a>/g)?.length).toBe(
      2,
    );
    // Without addresses there is no row.
    expect(render()).not.toContain(ORGAN_LINKS_LABEL);
  });

  test("offers the scan in 3D only on the scan the 3D view was built from", () => {
    const href = "/digital-twin?focus=heart&view=ct-reference";
    const render3d = (
      source: Readonly<{ dataset: string; subject: string }> | null,
      m = manifest,
    ) =>
      html(
        renderToStaticMarkup(
          createElement(ScanScreen, {
            list: { state: "ready", scans: [{ id: m.id, ok: true, manifest: m }] },
            chosen: null,
            demoOrganHrefs: { heart: "/digital-twin?focus=heart&subject=demo" },
            scanIn3d: source === null ? null : { source, hrefs: { heart: href } },
          }),
        ),
      );
    const { dataset, subject } = manifest.source;

    const out = render3d({ dataset, subject });
    expect(out).toContain(SCAN_IN_3D_LABEL);
    expect(out).toContain(
      'href="/digital-twin?focus=heart&amp;view=ct-reference">Heart</a>',
    );
    // Its own row, under the demo-body links, 44 px high on touch like them.
    expect(out.indexOf(SCAN_IN_3D_LABEL)).toBeGreaterThan(out.indexOf(ORGAN_LINKS_LABEL));
    expect(out.match(/pointer-coarse:min-h-11"[^>]*>Heart<\/a>/g)?.length).toBe(2);

    // Another scan is never said to be the one in 3D; the demo-body links stay.
    for (const other of [
      { dataset, subject: "p0002" },
      { dataset: "Another dataset", subject },
    ]) {
      expect(render3d(other)).not.toContain(SCAN_IN_3D_LABEL);
      expect(render3d(other)).toContain(ORGAN_LINKS_LABEL);
    }
    // Nor where the 3D build is not installed, or the heart is not in the scan.
    expect(render3d(null)).not.toContain(SCAN_IN_3D_LABEL);
    const noHeart = {
      ...manifest,
      organs: manifest.organs.map((o) =>
        o.key === "heart" ? { ...o, in_scan: false } : o,
      ),
    };
    expect(render3d({ dataset, subject }, noHeart)).not.toContain(SCAN_IN_3D_LABEL);
  });

  test("takes the scan's own title, and says Scans without one", () => {
    const titled = parseManifest({ ...phantomManifest(), title: "Abdominal scan" });
    if (!titled.ok) throw new Error(titled.reason);
    expect(render(titled.manifest)).toContain(">Abdominal scan</h1>");
    expect(render()).toContain(`>${SCAN_TITLE}</h1>`);
  });

  test("shows the slice count, the View button closed, the side note and each organ's source", () => {
    const out = render();
    expect(out).toContain(sliceCount(1, 3));
    expect(out).toContain("Slice 2 of 3");
    // The distance stays in sight beside the count, as on the old page.
    expect(sliceDistance(5)).toBe("5 mm from the first");
    expect(out).toContain(`${sliceDistance(5)}</span>`);
    expect(out).toContain('aria-valuetext="2 of 3, 5 mm from the first"');
    expect(out).toContain(`${VIEW_BUTTON}</button>`);
    expect(out).toContain('aria-expanded="false"');
    expect(out).toContain(SIDE_NOTE);
    // Every organ says where its outline came from, even when all come from one source.
    expect(out.split(OUTLINE_FROM_DATASET).length - 1).toBe(3);
  });

  test("names the examples, and says heart only for a scan that measures one organ", () => {
    expect(scanLabel(1)).toBe("Example 1");
    expect(scanLabel(2, "Heart")).toBe("Example 2, heart only");
  });
});

describe("the picture and the panel as pieces for another page", () => {
  /** A page with its own frame: it holds the scan and places the two pieces itself. */
  const Page = ({ parts }: { parts: "both" | "picture" }) => {
    const scan = useScan(manifest, "liver");
    const view = { id: "v", open: false, press: () => {}, onEscape: () => {} };
    return createElement(
      "main",
      null,
      createElement(ScanPicture, { scan, maxHeight: "60dvh" }),
      parts === "both" ? createElement(ScanPanel, { scan, view }) : null,
    );
  };
  const page = (parts: "both" | "picture") =>
    html(renderToStaticMarkup(createElement(Page, { parts })));

  test("the picture is as tall as its page allows, not sized for the Scans page", () => {
    const out = page("picture");
    expect(out).toContain("calc((60dvh) *");
    expect(out).not.toContain("--scan-room");
    // Alone it still says which side is which, and draws no View button that turns nothing.
    expect(out).toContain(SIDE_NOTE);
    expect(out).not.toContain(VIEW_BUTTON);
    expect(out).not.toContain(VOLUMES_HEADING);
  });

  test("both show the place the page holds, and the panel keeps the research-only line", () => {
    const out = page("both");
    expect(out).toContain('src="/api/scans/phantom-1/axial/001.webp"');
    expect(out).toContain('aria-pressed="true" class="flex w-full');
    expect(out).toContain(RESEARCH);
  });

  test("the Scans page keeps its own room around the slice", () => {
    const out = html(renderToStaticMarkup(createElement(ScanViewer, { manifest })));
    expect(out).toContain("calc((100dvh - var(--scan-room)) *");
    expect(out).toContain("[--scan-room:30rem] max-sm:[--scan-room:36rem]");
  });
});

describe("partly shown organs", () => {
  test("are the ones outlined on the first or last axial slice", () => {
    const square: [number, number][][] = [
      [
        [2, 2],
        [10, 2],
        [10, 9],
      ],
    ];
    const outlines = {
      axial: {
        "0": { liver: square },
        "1": { kidney_right: square },
        "2": { heart: square },
      },
    };
    expect([...partlyShown(outlines, 3)].sort()).toEqual(["heart", "liver"]);
    expect(partlyShown(null, 3).size).toBe(0);
    expect(partlyShown(outlines, undefined).size).toBe(0);
  });
});
