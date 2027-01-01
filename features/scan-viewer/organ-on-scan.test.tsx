import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { parseManifest, type ScanManifest, type ScanOrgan } from "./manifest";
import { OneOrganFacts, OneOrganPicture, OPEN_WHOLE_SCAN } from "./one-organ";
import { organsForPage, outlinesOf, scanForPage } from "./organ-on-scan";
import { PHANTOM_ID, phantomManifest } from "./phantom";
import { RESEARCH_ONLY, SCAN_INTRO } from "./scan-viewer-copy";

const base = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest;
})();

const organ = (key: string, more: Partial<ScanOrgan> = {}): ScanOrgan => ({
  key,
  label: key,
  colour: "#aabbcc",
  volume_ml: 120,
  outline_source: "dataset",
  ...more,
});

const scan = (id: string, organs: ScanOrgan[]): ScanManifest => ({ ...base, id, organs });

const RIGHT = organ("kidney_right", { label: "Right kidney", volume_ml: 117 });
const LEFT = organ("kidney_left", { label: "Left kidney", volume_ml: 129 });
const ABSENT = organ("kidney_right", { in_scan: false, volume_ml: null });
const CUT = organ("kidney_left", { volume_ml: null, cut_off: ["bottom"] });
const SPLEEN = organ("spleen", { twin_organ: null });

const keys = (found: readonly ScanOrgan[]) => found.map((one) => one.key);

describe("an organ page's organ on a scan", () => {
  test("a side is that side alone, and the page of both has both", () => {
    const organs = [LEFT, RIGHT, SPLEEN];
    expect(keys(organsForPage(organs, { key: "kidney", side: "right" }))).toEqual([
      "kidney_right",
    ]);
    expect(keys(organsForPage(organs, { key: "kidney", side: null }))).toEqual([
      "kidney_right",
      "kidney_left",
    ]);
    // The body has no spleen to light, but the spleen has a page.
    expect(keys(organsForPage(organs, { key: "spleen", side: null }))).toEqual([
      "spleen",
    ]);
  });

  test("an organ that is not in the scan is never offered", () => {
    expect(organsForPage([ABSENT, CUT], { key: "kidney", side: "right" })).toEqual([]);
    expect(scanForPage([scan("a", [ABSENT])], { key: "kidney", side: "right" })).toBe(
      null,
    );
    expect(scanForPage([scan("a", [LEFT])], { key: "brain", side: null })).toBe(null);
    expect(scanForPage([], { key: "kidney", side: null })).toBe(null);
  });

  test("a scan with the organ whole comes before one that cuts it off", () => {
    const scans = [scan("cut", [CUT, ABSENT]), scan("whole", [LEFT, RIGHT])];
    const pick = (side: "left" | null) =>
      scanForPage(scans, { key: "kidney", side })?.manifest.id;
    expect(pick("left")).toBe("whole");
    expect(pick(null)).toBe("whole");
    // Cut off is still better than nothing, and the page says that it is cut off.
    expect(
      scanForPage([scan("cut", [CUT])], { key: "kidney", side: "left" })?.manifest.id,
    ).toBe("cut");
  });

  test("sends the browser this organ alone and no slice's checksum", () => {
    const found = scanForPage([scan("a", [LEFT, RIGHT, SPLEEN])], {
      key: "kidney",
      side: "right",
    })!;
    expect(keys(found.manifest.organs)).toEqual(["kidney_right"]);
    expect(Object.keys(found.manifest.files)).toEqual(["outlines.json"]);
  });

  test("outlines no other organ", () => {
    const square: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 4],
    ];
    const outlines = {
      axial: { "1": { liver: [square], spleen: [square] }, "2": { liver: [square] } },
      coronal: {},
    };
    expect(outlinesOf(outlines, ["spleen"])).toEqual({
      axial: { "1": { spleen: [square] }, "2": {} },
      coronal: {},
    });
    expect(outlinesOf(null, ["spleen"])).toBe(null);
  });
});

describe("the organ page's scan", () => {
  const found = scanForPage([base], { key: "liver", side: null })!;

  test("draws the slices of that scan", () => {
    const html = renderToStaticMarkup(<OneOrganPicture {...found} />);
    expect(html).toContain(`/${PHANTOM_ID}/`);
    expect(html).toContain('type="range"');
  });

  test("says it is another person's, with the size, the credit and the whole scan", () => {
    const html = renderToStaticMarkup(
      <OneOrganFacts manifest={scan("a", [RIGHT])} />,
    ).replaceAll("&#x27;", "'");
    expect(html).toContain("117 ml");
    expect(html).toContain(SCAN_INTRO);
    expect(html).toContain(base.source.licence);
    expect(html).toContain(RESEARCH_ONLY);
    expect(html).toContain(`href="/scans?scan=a"`);
    expect(html).toContain(OPEN_WHOLE_SCAN);
  });

  test("gives a cut-off organ no size", () => {
    const html = renderToStaticMarkup(<OneOrganFacts manifest={scan("a", [CUT])} />);
    expect(html).toContain("Cut off by the edge of the scan (bottom)");
    expect(html).not.toMatch(/\d ml/);
  });
});
