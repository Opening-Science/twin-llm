// Genes and Population links and related reading (health map step 5). Synthetic data only:
// the GBD rows are the gbd-local package's synthetic export, never IHME data.
import { describe, expect, test } from "bun:test";

import { GBD_LOCAL_ATTRIBUTION } from "@/packages/gbd-local/constants";
import { MADE_UP_RISK_CSV } from "@/packages/gbd-local/made-up-results.test-helpers";
import { parseGbdResultsCsv } from "@/packages/gbd-local/results-csv";
import { gbdCauseById } from "@/packages/gbd-local/causes";
import { GBD_LOCATION_TABLE } from "@/packages/gbd-local/location-table";
import { healthMap } from "@/packages/health-map/shape";

import {
  relatedReading,
  GBD_MATCHES,
  gbdMatchOf,
  genesView,
  type MapDot,
  type MapLink,
  type PaperHit,
  figureKey,
  isPlainNextStep,
  POPULATION_CHOOSE_MESSAGE,
  POPULATION_EMPTY_MESSAGE,
  POPULATION_NEXT,
  POPULATION_NO_MATCH_MESSAGE,
  POPULATION_PAIRS,
  populationNoFigureMessage,
  shortPlace,
  populationCoverageNote,
  populationView,
  SYSTEM,
} from "./index";

const ALL_IDS = { causeIds: [493, 494, 589, 976], riskIds: [105, 107, 367] };
const IMPORTED_ON = "2026-12-20";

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
  expect(dots.length).toBeGreaterThanOrEqual(5);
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
  const SELECTION = {
    place: "Synthetic Land",
    year: 2021,
    sex: "both sexes",
    age: "all ages",
    ageStandardised: false,
  };
  const made = (
    val: number,
    lower: number | null = null,
    upper: number | null = null,
  ) => ({
    val,
    lower,
    upper,
  });
  /** Synthetic figures, not IHME data: every pair, with a total for two of them. */
  const FIGURES = new Map([
    [figureKey(107, 493), { attributed: made(1000, 800, 1200), total: made(4000) }],
    [figureKey(107, 494), { attributed: made(500, 400, 600), total: null }],
    [figureKey(107, 589), { attributed: made(200), total: made(800) }],
    [figureKey(367, 493), { attributed: made(900), total: null }],
  ]);
  const full = (figures = FIGURES, ids = ALL_IDS) =>
    populationView({ ...ids, importedOn: IMPORTED_ON, selection: SELECTION, figures });
  const asView = (result: ReturnType<typeof populationView>) => {
    if (result.kind !== "view") throw new Error(`expected a view: ${result.message}`);
    return result;
  };

  test("with every figure: 5 dots, 4 links, population view only, the comparison offered once", () => {
    const result = asView(full());
    checkShape(result.dots, result.links);
    expect(result.dots).toHaveLength(5);
    expect(result.links).toHaveLength(4);
    expect(result.dots.every((dot) => dot.views.join() === "population")).toBe(true);
    for (const link of result.links) {
      expect(link.kind).toBe("population");
      expect(link.at).toBe(IMPORTED_ON);
      expect(link.sources[0]?.label).toBe(GBD_LOCAL_ATTRIBUTION);
      expect(link.sources.some((source) => source.label.includes("2023"))).toBe(true);
      expect(link.text).toContain("It is about a group, not you.");
      expect(link.text).toContain("Synthetic Land, 2021, both sexes, all ages");
      expect(link.next).toBeNull();
      expect((link.size ?? "").length).toBeLessThanOrEqual(200);
    }
    expect(result.next).toEqual(POPULATION_NEXT);
    expect(isPlainNextStep(result.next)).toBe(true);
  });

  const HEART = "population-107-493";
  const heartWith = (
    attributed: ReturnType<typeof made>,
    total: ReturnType<typeof made> | null,
    ageStandardised = false,
  ) =>
    asView(
      populationView({
        ...ALL_IDS,
        importedOn: IMPORTED_ON,
        selection: { ...SELECTION, ageStandardised },
        figures: new Map([[figureKey(107, 493), { attributed, total }]]),
      }),
    ).links[0];

  test("the size gives GBD's rate, then the share, said to be worked out", () => {
    const size = (id: string) =>
      asView(full()).links.find((link) => link.id === id)?.size;
    expect(size(HEART)).toBe(
      "GBD estimates 1,000 healthy years lost per 100,000 people (range 800 to 1,200). Worked out from its figures, that is about 25 in 100 of those lost to ischaemic heart disease.",
    );
    expect(size("population-107-494")).toBe(
      "GBD estimates 500 healthy years lost per 100,000 people (range 400 to 600).",
    );
  });

  test("no share for age-standardised rates, or when the risk's figure is above the total, zero or below", () => {
    expect(heartWith(made(1000), made(4000), true)?.size).not.toContain("in 100 of");
    for (const val of [500, 0, -20]) {
      expect(heartWith(made(val), made(400))?.size).not.toContain("in 100 of");
    }
    expect(heartWith(made(400), made(0))?.size).not.toContain("in 100 of");
  });

  test("a small share or rate is never shown as 0", () => {
    const size = heartWith(made(0.4), made(4000))?.size;
    expect(size).toContain("GBD estimates 0.4 healthy years");
    expect(size).toContain("less than 1 in 100");
  });

  test("confidence is never high, and low when the range includes zero or is missing", () => {
    expect(heartWith(made(30, 20, 60), null)?.confidence.level).toBe("medium");
    expect(heartWith(made(30, -5, 60), null)?.confidence).toEqual({
      level: "low",
      reason: "A modelled estimate, not a count, and its range includes zero.",
    });
    expect(heartWith(made(30), null)?.confidence.level).toBe("low");
  });

  test("the map accepts the view for every place in GBD's table, with six-digit rates", () => {
    const figure = { attributed: made(99999, -88888, 111111), total: made(222222) };
    const figures = new Map(
      POPULATION_PAIRS.map((pair) => [figureKey(pair.risk, pair.cause), figure]),
    );
    const refused: string[] = [];
    for (const [, , , name] of GBD_LOCATION_TABLE) {
      for (const ageStandardised of [false, true]) {
        const { dots, links } = asView(
          populationView({
            ...ALL_IDS,
            importedOn: IMPORTED_ON,
            selection: {
              place: shortPlace(name),
              year: 2023,
              sex: "both sexes",
              age: ageStandardised ? "age-standardised" : "all ages",
              ageStandardised,
            },
            figures,
          }),
        );
        if (!healthMap.safeParse({ dots, links }).success) refused.push(name);
      }
    }
    expect(GBD_LOCATION_TABLE.length).toBeGreaterThan(1000);
    expect(refused).toEqual([]);
  });

  test("a pair without a figure for the chosen group is not drawn, and no nearest figure is used", () => {
    const result = asView(
      full(new Map([[figureKey(107, 494), FIGURES.get(figureKey(107, 494))!]])),
    );
    expect(result.links.map((link) => link.id)).toEqual(["population-107-494"]);
    expect(result.dots.map((dot) => dot.id).sort()).toEqual([
      "gbd-cause-494",
      "gbd-risk-107",
    ]);
    expect(full(new Map())).toEqual({
      kind: "empty",
      message: populationNoFigureMessage(SELECTION),
    });
  });

  test("before a group is chosen it asks for one", () => {
    expect(populationView({ ...ALL_IDS, importedOn: IMPORTED_ON })).toEqual({
      kind: "empty",
      message: POPULATION_CHOOSE_MESSAGE,
    });
  });

  test("glucose and BMI are not in the view", () => {
    const result = asView(full());
    expect(result.links.some((link) => link.id.startsWith("population-105-"))).toBe(
      false,
    );
    expect(
      result.dots.some((dot) =>
        dot.codes.some((c) => ["105", "976", "370"].includes(c.code)),
      ),
    ).toBe(false);
  });

  test("a dot carries the person's matching codes and everyday names", () => {
    const heart = asView(full()).dots.find((dot) => dot.id === "gbd-cause-493");
    expect(heart?.codes).toEqual([
      { system: SYSTEM.gbdCause, code: "493" },
      { system: SYSTEM.snomed, code: "414545008" },
      { system: SYSTEM.snomed, code: "22298006" },
    ]);
    expect(heart?.organ).toBe("heart");
    expect(heart?.alsoCalled).toContain("heart disease");
  });

  test("the longest country names have short labels", () => {
    expect(shortPlace("United Kingdom of Great Britain and Northern Ireland")).toBe(
      "the UK",
    );
    expect(shortPlace("Switzerland")).toBe("Switzerland");
  });

  test("nothing imported: no links, and it says how to add the data", () => {
    expect(populationView({ ...ALL_IDS, importedOn: null })).toEqual({
      kind: "empty",
      message: POPULATION_EMPTY_MESSAGE,
    });
  });

  test("an id missing from the imported data drops its links", () => {
    const result = asView(
      full(FIGURES, { causeIds: [493, 494, 589], riskIds: [107, 367] }),
    );
    expect(result.links.map((link) => link.id).sort()).toEqual([
      "population-107-493",
      "population-107-494",
      "population-107-589",
      "population-367-493",
    ]);
  });

  test("the synthetic risk export holds none of the linked causes, so the view says so", () => {
    const parsed = parseGbdResultsCsv(MADE_UP_RISK_CSV);
    if (!parsed.ok) throw new Error("the synthetic export should parse");
    const ids = {
      causeIds: parsed.rows.flatMap((row) => (row.causeId === null ? [] : [row.causeId])),
      riskIds: parsed.rows.flatMap((row) => (row.reiId === null ? [] : [row.reiId])),
    };
    expect(ids.riskIds).toContain(107);
    expect(populationView({ ...ids, importedOn: IMPORTED_ON })).toEqual({
      kind: "empty",
      message: POPULATION_NO_MATCH_MESSAGE,
    });
  });
});

describe("genes view", () => {
  const { dots, links } = genesView();

  test("two variants, each joined to a trait by a checked paper, four dots that each say something", () => {
    const ids = new Set(dots.map((dot) => dot.id));
    expect(ids.size).toBe(4);
    for (const link of links) {
      expect(ids.has(link.from) && ids.has(link.to)).toBe(true);
      expect(link.kind).toBe("research");
      expect(link.window).toBeNull();
      expect(link.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(links.map((link) => link.sources[0]?.ref)).toEqual([
      "https://doi.org/10.1046/j.1365-2125.1999.00898.x",
      "https://doi.org/10.1038/ng826",
    ]);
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

  test("caffeine says who broke it down faster and keeps the ratio with its source; lactase has no size", () => {
    const caffeine = links.find((link) => link.id === "gene-rs762551");
    expect(caffeine?.size).toBe(
      "Among 51 smokers, those with two copies of the A form broke caffeine down faster than the others. In 185 non-smokers no clear difference was seen.",
    );
    expect(caffeine?.sources[0]?.label).toContain(
      "1.37 with two A copies, 0.88 with one",
    );
    expect(links.find((link) => link.id === "gene-rs4988235")?.size).toBeNull();
    expect(dots.every((dot) => (dot.alsoCalled?.length ?? 0) > 0)).toBe(true);
  });

  test("lactase says who it holds for, with the study of other variants as a source", () => {
    const lactase = links.find((link) => link.id === "gene-rs4988235");
    expect(lactase?.text).toStartWith("In Europeans,");
    expect(lactase?.text).toContain("Tanzania, Kenya and Sudan, other variants did");
    expect(lactase?.sources.map((source) => source.ref)).toContain(
      "https://doi.org/10.1038/ng1946",
    );
  });

  test("every next step is something to look at or ask, with no advice or prediction", () => {
    for (const link of links) {
      expect(link.next).not.toBeNull();
      expect(isPlainNextStep(link.next as NonNullable<MapLink["next"]>)).toBe(true);
      expect(link.next?.text).not.toMatch(
        /\b(diet|eat|avoid|train|should|risk of|you will|likely)\b/i,
      );
    }
  });

  test("the smoker-only caffeine finding is low confidence; lactase is medium", () => {
    const level = (rsid: string) =>
      links.find((link) => link.id === `gene-${rsid}`)?.confidence.level;
    expect(level("rs762551")).toBe("low");
    expect(level("rs4988235")).toBe("medium");
  });

  test("APOE, MTHFR and ACTN3 are left out", () => {
    const rsids = dots.flatMap((dot) => dot.codes.map((c) => c.code));
    for (const rsid of ["rs429358", "rs7412", "rs1801133", "rs1801131", "rs1815739"]) {
      expect(rsids).not.toContain(rsid);
    }
  });
});

describe("related reading", () => {
  const { dots, links } = genesView();
  const lactase = links.find((link) => link.id === "gene-rs4988235") as MapLink;
  const hit = (over: Partial<PaperHit>): PaperHit => ({
    title: "Synthetic guideline",
    year: 2025,
    doi: null,
    url: null,
    kind: "Guideline",
    passage: null,
    ...over,
  });

  test("sends only the two labels as the topic, and returns up to three documents apart from the link", async () => {
    const topics: string[] = [];
    const before = structuredClone(lactase);
    const result = await relatedReading(lactase, dots, async (topic) => {
      topics.push(topic);
      return [
        hit({ doi: "10.1038/ng826" }),
        hit({ title: "A", doi: "10.0000/synthetic.1", passage: "A synthetic passage." }),
        hit({ title: "B", url: "https://example.org/b" }),
        hit({ title: "No reference" }),
        hit({ title: "C", doi: "10.0000/synthetic.3" }),
        hit({ title: "D", doi: "10.0000/synthetic.4" }),
      ];
    });
    expect(topics).toEqual(["Lactase persistence variant Milk sugar digestion"]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.related).toEqual([
      {
        label: "Guideline: A (2025)",
        ref: "https://doi.org/10.0000/synthetic.1",
        passage: "A synthetic passage.",
      },
      { label: "Guideline: B (2025)", ref: "https://example.org/b", passage: null },
      {
        label: "Guideline: C (2025)",
        ref: "https://doi.org/10.0000/synthetic.3",
        passage: null,
      },
    ]);
    expect(lactase).toEqual(before);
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
    expect(await relatedReading(link, withValue, search)).toEqual({
      ok: false,
      reason: "number",
    });
    const withRsid = [
      { ...withValue[0], label: "rs762551" } as MapDot,
      withValue[1] as MapDot,
    ];
    expect((await relatedReading(link, withRsid, search)).ok).toBe(false);
    expect(called).toBe(false);
  });

  test("population links get no related reading", async () => {
    const result = populationView({
      ...ALL_IDS,
      importedOn: IMPORTED_ON,
      selection: {
        place: "Synthetic Land",
        year: 2021,
        sex: "both sexes",
        age: "all ages",
        ageStandardised: false,
      },
      figures: new Map([
        [
          figureKey(107, 494),
          { attributed: { val: 1, lower: null, upper: null }, total: null },
        ],
      ]),
    });
    if (result.kind !== "view") throw new Error("expected a view");
    const link = result.links[0] as MapLink;
    expect(
      await relatedReading(link, result.dots, async () => [hit({ doi: "10.0000/x" })]),
    ).toEqual({
      ok: false,
      reason: "population",
    });
  });
});

describe("the health map's own check", () => {
  const problems = (dots: readonly MapDot[], links: readonly MapLink[]) =>
    healthMap.safeParse({ dots, links }).error?.issues ?? [];

  test("accepts the genes view as it stands", () => {
    const { dots, links } = genesView();
    expect(problems(dots, links)).toEqual([]);
  });

  test("accepts a full population view", () => {
    const figure = { val: 1000, lower: 800, upper: 1200 };
    const result = populationView({
      ...ALL_IDS,
      importedOn: IMPORTED_ON,
      selection: {
        place: "Synthetic Land",
        year: 2021,
        sex: "both sexes",
        age: "all ages",
        ageStandardised: false,
      },
      figures: new Map(
        POPULATION_PAIRS.map((pair) => [
          figureKey(pair.risk, pair.cause),
          { attributed: figure, total: { val: 4000, lower: null, upper: null } },
        ]),
      ),
    });
    if (result.kind !== "view") throw new Error(result.message);
    expect(result.links).toHaveLength(POPULATION_PAIRS.length);
    expect(problems(result.dots, result.links)).toEqual([]);
  });
});
