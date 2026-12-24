import { describe, expect, test } from "bun:test";

import { GBD_LOCAL_ATTRIBUTION } from "@/packages/gbd-local/constants";
import { GBD_ATTRIBUTION_LINE } from "@/packages/gbd-mcp/constants";

import { madeUpPersonMap } from "./made-up-person";
import { healthMap, mapLink, mapProblems, type MapLink } from "./shape";

const LINK: MapLink = {
  id: "a~b",
  from: "a",
  to: "b",
  kind: "research",
  accepted: true,
  suggestedBy: null,
  text: "A plain sentence.",
  sources: [{ label: "A guideline", ref: "https://example.org/guideline" }],
  at: "2026-12-24",
  window: null,
  confidence: { level: "high", reason: "A guideline." },
};

const issues = (value: unknown): string[] => {
  const result = mapLink.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("a map link", () => {
  test("a sound link passes", () => {
    expect(issues(LINK)).toEqual([]);
  });

  test("no link without a source", () => {
    expect(issues({ ...LINK, sources: [] })).toContain(
      "a link needs at least one source",
    );
  });

  test("a source ref is a URL, a DOI, a record or a person's date", () => {
    for (const ref of [
      "https://example.org/guideline",
      "10.1093/eurheartj/ehz455",
      "doi:10.1093/eurheartj/ehz455",
      "record:observations:42",
      "person:2026-11-16",
    ]) {
      expect(issues({ ...LINK, sources: [{ label: "A source", ref }] })).toEqual([]);
    }
    for (const ref of [
      "Smith et al., 2025",
      "a guideline",
      "www.example.org",
      "person:yesterday",
    ]) {
      expect(issues({ ...LINK, sources: [{ label: "A source", ref }] })).toEqual([
        "a source ref is a URL, a DOI, record:<table>:<id> or person:<date>",
      ]);
    }
  });

  test("every link carries a real date", () => {
    expect(issues({ ...LINK, at: undefined }).length).toBeGreaterThan(0);
    expect(issues({ ...LINK, at: "2026-02-30" }).length).toBeGreaterThan(0);
  });

  test("a link joins two different dots", () => {
    expect(issues({ ...LINK, to: "a" })).toContain("a link joins two different dots");
  });

  test("a window does not end before it starts", () => {
    expect(
      issues({ ...LINK, window: { start: "2026-12-02", end: "2026-12-01" } }),
    ).toContain("the window ends before it starts");
  });

  test("'suggested' is not a kind: a suggestion is a link with suggestedBy, unaccepted", () => {
    expect(issues({ ...LINK, kind: "suggested" }).length).toBeGreaterThan(0);
    expect(
      issues({ ...LINK, kind: "measured", accepted: false, suggestedBy: "m" }),
    ).toEqual([]);
  });

  test("a model never suggests a person's or a population link", () => {
    expect(issues({ ...LINK, kind: "person", suggestedBy: "m" }).length).toBeGreaterThan(
      0,
    );
    expect(
      issues({
        ...LINK,
        kind: "population",
        suggestedBy: "m",
        sources: [{ label: GBD_ATTRIBUTION_LINE, ref: "https://ghdx.healthdata.org" }],
      }).length,
    ).toBeGreaterThan(0);
  });

  test("a population link may carry the local store's GBD 2023 line", () => {
    expect(
      issues({
        ...LINK,
        kind: "population",
        sources: [{ label: GBD_LOCAL_ATTRIBUTION, ref: "https://ghdx.healthdata.org" }],
      }),
    ).toEqual([]);
  });

  test("a population link with another GBD year is refused", () => {
    expect(
      issues({
        ...LINK,
        kind: "population",
        sources: [
          {
            label:
              "Population estimate (IHME GBD 2019), not a statement about this person.",
            ref: "https://ghdx.healthdata.org",
          },
        ],
      }).length,
    ).toBe(1);
  });

  test("a population link carries the GBD attribution", () => {
    expect(issues({ ...LINK, kind: "population" }).length).toBeGreaterThan(0);
    expect(
      issues({
        ...LINK,
        kind: "population",
        sources: [{ label: GBD_ATTRIBUTION_LINE, ref: "https://ghdx.healthdata.org" }],
      }),
    ).toEqual([]);
  });
});

describe("a map as a whole", () => {
  const dot = (id: string, views: ("daily" | "population")[] = ["daily"]) => ({
    id,
    label: id,
    views,
    codes: [],
    organ: null,
  });

  test("links end on dots in the map, and ids are unique", () => {
    expect(
      mapProblems({ dots: [dot("a"), dot("a")], links: [LINK, LINK] }).sort(),
    ).toEqual([
      'link "a~b" ends on "b", which is not in the map',
      'link "a~b" ends on "b", which is not in the map',
      'two dots share the id "a"',
      'two links share the id "a~b"',
    ]);
  });

  test("population figures stay apart from the person's own dots", () => {
    const population = {
      ...LINK,
      kind: "population" as const,
      sources: [{ label: GBD_ATTRIBUTION_LINE, ref: "https://ghdx.healthdata.org" }],
    };
    expect(
      mapProblems({ dots: [dot("a"), dot("b", ["population"])], links: [population] }),
    ).toEqual(['population link "a~b" ends on "a", which is not in the population view']);
    expect(
      mapProblems({ dots: [dot("a"), dot("b", ["population"])], links: [LINK] }),
    ).toEqual([
      'link "a~b" joins the population-only dot "b"; population figures are about groups',
    ]);
  });
});

describe("the made-up person", () => {
  const map = madeUpPersonMap();

  test("passes every check", () => {
    expect(healthMap.safeParse(map).success).toBe(true);
    expect(mapProblems(map)).toEqual([]);
  });

  test("Daily life and Body each open with 6 to 12 dots", () => {
    for (const view of ["daily", "body"] as const) {
      const count = map.dots.filter((dot) => dot.views.includes(view)).length;
      expect(count).toBeGreaterThanOrEqual(6);
      expect(count).toBeLessThanOrEqual(12);
    }
  });

  test("its one suggestion starts unaccepted", () => {
    const suggested = map.links.filter((link) => link.suggestedBy !== null);
    expect(suggested.map((link) => link.accepted)).toEqual([false]);
  });

  test("each call returns a fresh copy", () => {
    const first = madeUpPersonMap();
    first.dots.pop();
    expect(madeUpPersonMap().dots.length).toBe(map.dots.length);
  });
});
