import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  parseManifest,
  type ScanManifest,
  type ScanOrgan,
  type ScanOutlines,
} from "./manifest";
import { asOneOrgan, OneOrganFacts, OneOrganPicture, OPEN_WHOLE_SCAN } from "./one-organ";
import {
  organsForPage,
  type OutlinedScan,
  outlinesOf,
  scanForPage,
  slicesShown,
} from "./organ-on-scan";
import { PHANTOM_ID, phantomManifest } from "./phantom";
import {
  EXAMPLE_CHIP,
  NOT_IN_SCAN,
  PARTLY_SHOWN,
  RESEARCH_ONLY,
  SCAN_INTRO,
} from "./scan-viewer-copy";
import { type OpenScan } from "./use-scan";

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

const square: [number, number][] = [
  [0, 0],
  [4, 0],
  [4, 4],
];
const big: [number, number][] = [
  [0, 0],
  [9, 0],
  [9, 9],
];

/** A scan whose pictures outline its organs on one axial slice. */
const open = (id: string, organs: ScanOrgan[], slice = 1): OutlinedScan => ({
  manifest: scan(id, organs),
  outlines: {
    axial: {
      [slice]: Object.fromEntries(
        organs.filter((one) => one !== ABSENT).map((one) => [one.key, [square]]),
      ),
    },
  },
});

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
    const right = { key: "kidney", side: "right" } as const;
    expect(scanForPage([open("a", [ABSENT])], right)).toBe(null);
    expect(scanForPage([open("a", [LEFT])], { key: "brain", side: null })).toBe(null);
    expect(scanForPage([], { key: "kidney", side: null })).toBe(null);
  });

  test("an organ with a size but no outline in the pictures is never offered", () => {
    const page = { key: "spleen", side: null } as const;
    const manifest = scan("a", [SPLEEN]);
    expect(scanForPage([{ manifest, outlines: { axial: {} } }], page)).toBe(null);
    expect(scanForPage([{ manifest, outlines: null }], page)).toBe(null);
    expect(scanForPage([open("a", [SPLEEN])], page)?.manifest.id).toBe("a");
  });

  test("a scan with the organ whole comes before one that cuts it off", () => {
    const scans = [open("cut", [CUT, ABSENT]), open("whole", [LEFT, RIGHT])];
    const pick = (side: "left" | null) =>
      scanForPage(scans, { key: "kidney", side })?.manifest.id;
    expect(pick("left")).toBe("whole");
    expect(pick(null)).toBe("whole");
    // Cut off is still better than nothing, and the page says that it is cut off.
    expect(
      scanForPage([open("cut", [CUT])], { key: "kidney", side: "left" })?.manifest.id,
    ).toBe("cut");
  });

  test("whole in the pictures comes before partly, and partly is said", () => {
    const page = { key: "spleen", side: null } as const;
    const last = base.planes.axial!.count - 1;
    const partly = open("partly", [SPLEEN], last);
    expect(scanForPage([partly], page)?.partly).toEqual(["spleen"]);
    const best = scanForPage([partly, open("whole", [SPLEEN])], page);
    expect(best?.manifest.id).toBe("whole");
    expect(best?.partly).toEqual([]);
  });

  test("of a pair, the one that is missing stays to be named", () => {
    const found = scanForPage([open("a", [LEFT, ABSENT])], { key: "kidney", side: null });
    expect(keys(found!.manifest.organs)).toEqual(["kidney_right", "kidney_left"]);
    const html = renderToStaticMarkup(<OneOrganFacts {...found!} />);
    expect(html).toContain(NOT_IN_SCAN);
  });

  test("sends the browser this organ alone and no slice's checksum", () => {
    const found = scanForPage([open("a", [LEFT, RIGHT, SPLEEN])], {
      key: "kidney",
      side: "right",
    })!;
    expect(keys(found.manifest.organs)).toEqual(["kidney_right"]);
    expect(Object.keys(found.manifest.files)).toEqual(["outlines.json"]);
  });

  test("outlines no other organ", () => {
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

describe("the slice the organ page shows", () => {
  const outlines: ScanOutlines = {
    axial: { "1": { liver: [square] }, "3": { liver: [big] } },
    coronal: { "5": { liver: [square] }, "6": { liver: [big] } },
  };
  const middle = { axial: 2, coronal: 9 };

  test("is the organ's largest in both directions until the reader chooses", () => {
    expect(slicesShown({}, outlines, "liver", middle)).toEqual({ axial: 3, coronal: 6 });
    expect(slicesShown({ axial: 1 }, outlines, "liver", middle)).toEqual({
      axial: 1,
      coronal: 6,
    });
  });

  test("stays where the reader put it when the outlines arrive late", () => {
    expect(slicesShown({ axial: 0 }, null, "liver", middle).axial).toBe(0);
    expect(slicesShown({ axial: 0 }, outlines, "liver", middle).axial).toBe(0);
  });

  test("is the middle one while there are no outlines", () => {
    expect(slicesShown({}, null, "liver", middle)).toEqual(middle);
  });

  test("the picture gets this organ's outlines alone, and a move is kept per direction", () => {
    const moved: [string, number][] = [];
    const whole = {
      manifest: base,
      outlines: { axial: { "3": { liver: [big], spleen: [square] } }, coronal: {} },
      active: "liver",
      place: { organ: "liver", plane: "coronal", slices: middle },
    } as unknown as OpenScan;
    const choose = (plane: string, slice: number) => void moved.push([plane, slice]);
    const shown = asOneOrgan(whole, ["liver"], {}, choose);
    expect(shown.outlines?.axial).toEqual({ "3": { liver: [big] } });
    expect(shown.place.slices).toEqual({ axial: 3, coronal: 9 });
    expect(shown.active).toBe("liver");
    shown.showSlice(4);
    expect(moved).toEqual([["coronal", 4]]);
    expect(asOneOrgan(whole, ["liver", "spleen"], {}, choose).active).toBe(null);
  });
});

describe("the organ page's scan", () => {
  const liver = base.organs.find((one) => one.key === "liver")!;
  const found = scanForPage([open(PHANTOM_ID, [liver])], { key: "liver", side: null })!;

  test("draws the slices of that scan", () => {
    const html = renderToStaticMarkup(<OneOrganPicture {...found} />);
    expect(html).toContain(`/${PHANTOM_ID}/`);
    expect(html).toContain('type="range"');
    expect(html).toContain(EXAMPLE_CHIP);
  });

  test("says it is another person's, with the size, the credit and the whole scan", () => {
    const html = renderToStaticMarkup(
      <OneOrganFacts
        manifest={{
          ...scan("a", [RIGHT]),
          source: { ...base.source, citation: "Someone, Somewhere 2023" },
        }}
        partly={["kidney_right"]}
      />,
    ).replaceAll("&#x27;", "'");
    expect(html).toContain("117 ml");
    expect(html).toContain(PARTLY_SHOWN);
    expect(html).toContain("Someone, Somewhere 2023");
    expect(html).toContain(SCAN_INTRO);
    expect(html).toContain(base.source.licence);
    expect(html).toContain(RESEARCH_ONLY);
    expect(html).toContain(`href="/scans?scan=a"`);
    expect(html).toContain(OPEN_WHOLE_SCAN);
  });

  test("gives a cut-off organ no size", () => {
    const html = renderToStaticMarkup(
      <OneOrganFacts manifest={scan("a", [CUT])} partly={["kidney_left"]} />,
    );
    expect(html).toContain("Cut off by the edge of the scan (bottom)");
    expect(html).not.toMatch(/\d ml/);
    expect(html).not.toContain(PARTLY_SHOWN);
  });
});
