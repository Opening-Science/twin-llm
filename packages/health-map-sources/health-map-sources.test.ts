// Genes, Population and paper links (health map step 5). Made-up data only:
// the GBD rows are the gbd-local package's made-up export, never IHME data.
import { describe, expect, test } from "bun:test";

import { GBD_LOCAL_ATTRIBUTION } from "@/packages/gbd-local/constants";
import { MADE_UP_RISK_CSV } from "@/packages/gbd-local/made-up-results.test-helpers";
import { parseGbdResultsCsv } from "@/packages/gbd-local/results-csv";
import { gbdCauseById } from "@/packages/gbd-local/causes";

import {
  attachPapers,
  GBD_MATCHES,
  gbdMatchOf,
  genesView,
  type MapDot,
  type MapLink,
  type PaperHit,
  POPULATION_EMPTY_MESSAGE,
  POPULATION_NO_MATCH_MESSAGE,
  populationCoverageNote,
  populationView,
  SYSTEM,
} from "./index";

const ALL_IDS = { causeIds: [493, 494, 589, 976], riskIds: [105, 107, 367] };
const IMPORTED_ON = "2026-12-20";

const view = (ids = ALL_IDS, importedOn: string | null = IMPORTED_ON) =>
  populationView({ ...ids, importedOn });

/** The shape's checks, as the plan lists them. */
const checkShape = (dots: readonly MapDot[], links: readonly MapLink[]) => {
  const ids = new Set(dots.map((dot) => dot.id));
  expect(ids.size).toBe(dots.length);
  expect(new Set(links.map((link) => link.id)).size).toBe(links.length);
  for (const link of links) {
    expect(ids.has(link.from) && ids.has(link.to) && link.from !== link.to).toBe(true);
    expect(link.sources.length).toBeGreaterThan(0);
    expect(link.sources.every((source) => source.ref.length > 0)).toBe(true);
    expect(link.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(link.suggestedBy).toBeNull();
  }
  expect(dots.length).toBeGreaterThanOrEqual(6);
  expect(dots.length).toBeLessThanOrEqual(12);
};

describe("matching table", () => {
  test("every GBD cause id it names is in IHME's cause table, and no code is matched twice", () => {
    for (const row of GBD_MATCHES.filter((entry) => entry.gbd.kind === "cause")) {
      expect(gbdCauseById(row.gbd.id)).not.toBeNull();
    }
    const codes = GBD_MATCHES.flatMap((row) =>
      row.codes.map((c) => `${c.system}|${c.code}`),
    );
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("heart attack and kidney disease stage 1 are 'part of' their GBD group, and the screen says so", () => {
    const heartAttack = { system: SYSTEM.snomed, code: "22298006" };
    expect(gbdMatchOf(heartAttack)?.match).toBe("part of");
    expect(populationCoverageNote(heartAttack)).toBe(
      "The estimate covers all of ischaemic heart disease, not only myocardial infarction.",
    );
    expect(gbdMatchOf({ system: SYSTEM.snomed, code: "431855005" })?.match).toBe(
      "part of",
    );
    expect(
      populationCoverageNote({ system: SYSTEM.snomed, code: "230690007" }),
    ).toBeNull();
  });

  test("codes left out stay out", () => {
    for (const code of ["2345-7", "4548-4", "2160-0"]) {
      expect(gbdMatchOf({ system: SYSTEM.loinc, code })).toBeNull();
    }
    expect(gbdMatchOf({ system: SYSTEM.snomed, code: "59621000" })).toBeNull();
  });
});

describe("population view", () => {
  test("with everything imported: 7 dots, 6 links, population view only, no numbers", () => {
    const result = view();
    if (result.kind !== "view") throw new Error("expected a view");
    checkShape(result.dots, result.links);
    expect(result.dots).toHaveLength(7);
    expect(result.links).toHaveLength(6);
    expect(result.dots.every((dot) => dot.views.join() === "population")).toBe(true);
    for (const link of result.links) {
      expect(link.kind).toBe("population");
      expect(link.at).toBe(IMPORTED_ON);
      expect(link.sources[0]?.label).toBe(GBD_LOCAL_ATTRIBUTION);
      expect(link.sources.some((source) => source.label.includes("2023"))).toBe(true);
      expect(link.text.replace("type 2", "")).not.toMatch(/\d/);
    }
  });

  test("BMI is matched but has no link, so it is not in the view", () => {
    const result = view();
    if (result.kind !== "view") throw new Error("expected a view");
    expect(result.dots.some((dot) => dot.codes.some((c) => c.code === "39156-5"))).toBe(
      false,
    );
    expect(result.dots.some((dot) => dot.codes.some((c) => c.code === "370"))).toBe(
      false,
    );
  });

  test("glucose and type 2 diabetes is not worded as an ordinary risk", () => {
    const result = view();
    if (result.kind !== "view") throw new Error("expected a view");
    const link = result.links.find((entry) => entry.id === "population-105-976");
    expect(link?.text).toContain(
      "Diabetes is diagnosed by high glucose, so this is not a separate risk",
    );
  });

  test("a dot carries the person's matching codes, so estimates come through them", () => {
    const result = view();
    if (result.kind !== "view") throw new Error("expected a view");
    const heart = result.dots.find((dot) => dot.id === "gbd-cause-493");
    expect(heart?.codes).toEqual([
      { system: SYSTEM.gbdCause, code: "493" },
      { system: SYSTEM.snomed, code: "414545008" },
      { system: SYSTEM.snomed, code: "22298006" },
    ]);
    expect(heart?.organ).toBe("heart");
  });

  test("nothing imported: no links, and it says how to add the data", () => {
    expect(view(ALL_IDS, null)).toEqual({
      kind: "empty",
      message: POPULATION_EMPTY_MESSAGE,
    });
  });

  test("an id missing from the imported data drops its links", () => {
    const result = view({ causeIds: [493, 494, 589, 976], riskIds: [107, 367] });
    if (result.kind !== "view") throw new Error("expected a view");
    expect(result.links.map((link) => link.id).sort()).toEqual([
      "population-107-493",
      "population-107-494",
      "population-107-589",
      "population-367-493",
    ]);
    expect(result.dots.some((dot) => dot.id === "gbd-risk-105")).toBe(false);
    expect(result.dots.some((dot) => dot.id === "gbd-cause-976")).toBe(false);
  });

  test("the made-up risk export holds none of the linked causes, so the view says so", () => {
    const parsed = parseGbdResultsCsv(MADE_UP_RISK_CSV);
    if (!parsed.ok) throw new Error("the made-up export should parse");
    const ids = {
      causeIds: parsed.rows.flatMap((row) => (row.causeId === null ? [] : [row.causeId])),
      riskIds: parsed.rows.flatMap((row) => (row.reiId === null ? [] : [row.reiId])),
    };
    expect(ids.riskIds).toContain(107);
    expect(view(ids)).toEqual({ kind: "empty", message: POPULATION_NO_MATCH_MESSAGE });
  });
});

describe("genes view", () => {
  const { dots, links } = genesView();

  test("three variants, each joined to a trait by one checked paper", () => {
    checkShape(dots, links);
    expect(links.map((link) => link.sources[0]?.ref)).toEqual([
      "https://doi.org/10.1046/j.1365-2125.1999.00898.x",
      "https://doi.org/10.1038/ng826",
      "https://doi.org/10.1086/377590",
    ]);
    expect(links.every((link) => link.kind === "research" && link.window === null)).toBe(
      true,
    );
  });

  test("wording is about groups of people, and no dot names an allele", () => {
    for (const link of links) {
      expect(link.text).toContain(
        "It is about groups of people, not a result about you.",
      );
      expect(link.text).not.toMatch(
        /\byou (have|carry)\b|\byour (gene|variant|result)\b/i,
      );
    }
    expect(dots.flatMap((dot) => dot.codes).every((c) => c.system === SYSTEM.rsid)).toBe(
      true,
    );
    expect(
      dots.some((dot) => /\b[ACGT]\/[ACGT]\b|allele|genotype/i.test(dot.label)),
    ).toBe(false);
  });

  test("ACTN3 and the CYP1A2 smoker-only finding are low confidence; lactase is high", () => {
    const level = (rsid: string) =>
      links.find((link) => link.id === `gene-${rsid}`)?.confidence.level;
    expect(level("rs1815739")).toBe("low");
    expect(level("rs762551")).toBe("low");
    expect(level("rs4988235")).toBe("high");
  });

  test("APOE and MTHFR are left out", () => {
    const rsids = dots.flatMap((dot) => dot.codes.map((c) => c.code));
    for (const rsid of ["rs429358", "rs7412", "rs1801133", "rs1801131"]) {
      expect(rsids).not.toContain(rsid);
    }
  });
});

describe("attaching papers", () => {
  const { dots, links } = genesView();
  const lactase = links.find((link) => link.id === "gene-rs4988235") as MapLink;
  const hit = (over: Partial<PaperHit>): PaperHit => ({
    title: "Made-up guideline",
    year: 2025,
    doi: null,
    url: null,
    kind: "Guideline",
    passage: null,
    ...over,
  });

  test("sends only the two labels as the topic, and adds up to three new sources", async () => {
    const topics: string[] = [];
    const result = await attachPapers(lactase, dots, async (topic) => {
      topics.push(topic);
      return [
        hit({ doi: "10.1038/ng826" }),
        hit({ title: "A", doi: "10.0000/made-up.1", passage: "A made-up passage." }),
        hit({ title: "B", url: "https://example.org/b" }),
        hit({ title: "No reference" }),
        hit({ title: "C", doi: "10.0000/made-up.3" }),
        hit({ title: "D", doi: "10.0000/made-up.4" }),
      ];
    });
    expect(topics).toEqual(["Lactase persistence variant Milk sugar digestion"]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.link.sources.map((source) => source.ref)).toEqual([
      "https://doi.org/10.1038/ng826",
      "https://doi.org/10.0000/made-up.1",
      "https://example.org/b",
      "https://doi.org/10.0000/made-up.3",
    ]);
    expect(result.link.sources[1]?.label).toBe("Guideline: A (2025)");
    expect(result.passages).toEqual([
      { ref: "https://doi.org/10.0000/made-up.1", passage: "A made-up passage." },
    ]);
  });

  test("a topic carrying a number or an rsID is never sent", async () => {
    let called = false;
    const search = async () => {
      called = true;
      return [];
    };
    const withValue: MapDot[] = [
      { id: "a", label: "Glucose 72", views: ["daily"], codes: [], organ: null },
      { id: "b", label: "Sleep", views: ["daily"], codes: [], organ: null },
    ];
    const link = { ...lactase, from: "a", to: "b" };
    expect(await attachPapers(link, withValue, search)).toEqual({
      ok: false,
      reason: "number",
    });
    const withRsid = [
      { ...withValue[0], label: "rs762551" } as MapDot,
      withValue[1] as MapDot,
    ];
    expect((await attachPapers(link, withRsid, search)).ok).toBe(false);
    expect(called).toBe(false);
  });

  test("population links keep their GBD sources only", async () => {
    const result = view();
    if (result.kind !== "view") throw new Error("expected a view");
    const link = result.links[0] as MapLink;
    expect(
      await attachPapers(link, result.dots, async () => [hit({ doi: "10.0000/x" })]),
    ).toEqual({
      ok: false,
      reason: "population",
    });
  });
});
