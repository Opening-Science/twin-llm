// What the population view reads from the local GBD store. Synthetic figures
// only, in an in-memory stand-in that applies the store's own filters.
import { describe, expect, test } from "bun:test";

import type { PrismaClient } from "@/generated/prisma/client";

import { figureKey, POPULATION_PAIRS, populationView } from "./population";
import { gbdImported, type PopulationChoice } from "./population-store";

type Row = Readonly<{
  measureId: number;
  metricId: number;
  sexId: number;
  ageId: number;
  year: number;
  locationId: number;
  locationName: string;
  causeId: number | null;
  causeName: string | null;
  reiId: number | null;
  reiName: string | null;
  val: number;
  lower: number | null;
  upper: number | null;
}>;

const DALYS = 2;
const RATE = 3;
const ALL_AGES = 22;
const AGE_STANDARDISED = 27;

/** High blood pressure and ischaemic heart disease for the chosen group. */
const PAIR: Row = {
  measureId: DALYS,
  metricId: RATE,
  sexId: 3,
  ageId: ALL_AGES,
  year: 2021,
  locationId: 1,
  locationName: "Synthetic Land",
  causeId: 493,
  causeName: "Ischaemic heart disease",
  reiId: 107,
  reiName: "High systolic blood pressure",
  val: 1000,
  lower: 800,
  upper: 1200,
};
/** The disease's own total: the same group with no risk. */
const TOTAL: Row = {
  ...PAIR,
  reiId: null,
  reiName: null,
  val: 4000,
  lower: 3500,
  upper: 4500,
};

const matches = (row: Row, where: Record<string, unknown> = {}): boolean =>
  Object.entries(where).every(([field, wanted]) => {
    const held = row[field as keyof Row];
    if (typeof wanted !== "object" || wanted === null) return held === wanted;
    if ("in" in wanted) return (wanted.in as unknown[]).includes(held);
    if ("not" in wanted) return held !== wanted.not;
    throw new Error(`the stand-in does not know this filter on ${field}`);
  });

const databaseWith = (rows: readonly Row[], importedAt: string | null): PrismaClient =>
  ({
    gbdEstimate: {
      groupBy: async (query: { by: (keyof Row)[]; where?: Record<string, unknown> }) => [
        ...new Map(
          rows
            .filter((row) => matches(row, query.where))
            .map((row) => {
              const group = Object.fromEntries(query.by.map((key) => [key, row[key]]));
              return [JSON.stringify(group), group];
            }),
        ).values(),
      ],
      findMany: async (query: { where: Record<string, unknown>; take: number }) =>
        rows.filter((row) => matches(row, query.where)).slice(0, query.take),
    },
    gbdImport: {
      findFirst: async (query: { where?: unknown }) =>
        importedAt === null || query.where !== undefined
          ? null
          : { importedAt: new Date(importedAt) },
    },
  }) as unknown as PrismaClient;

const CHOICE: PopulationChoice = {
  locationId: 1,
  sexId: 3,
  ageId: ALL_AGES,
  year: 2021,
  words: { place: "Synthetic Land", year: 2021, sex: "both sexes", age: "all ages" },
};
const IMPORTED_AT = "2026-12-20T09:30:00Z";
const KEY = figureKey(107, 493);

describe("what the population view reads from the GBD store", () => {
  test("an empty store has no import day, no ids and no figures", async () => {
    const imported = await gbdImported(databaseWith([], null), CHOICE);
    expect(imported).toMatchObject({ causeIds: [], riskIds: [], importedOn: null });
    expect(imported.figures?.size).toBe(0);
  });

  test("before a group is chosen: the ids and the import day, no figures", async () => {
    expect(await gbdImported(databaseWith([PAIR, TOTAL], IMPORTED_AT), null)).toEqual({
      causeIds: [493],
      riskIds: [107],
      importedOn: "2026-12-20",
      selection: null,
    });
  });

  test("a pair's rate comes with the disease's own total, not the other way round", async () => {
    for (const rows of [
      [PAIR, TOTAL],
      [TOTAL, PAIR],
    ]) {
      const { figures } = await gbdImported(databaseWith(rows, IMPORTED_AT), CHOICE);
      expect([...(figures ?? [])]).toEqual([
        [
          KEY,
          {
            attributed: { val: 1000, lower: 800, upper: 1200 },
            total: { val: 4000, lower: 3500, upper: 4500 },
          },
        ],
      ]);
    }
  });

  test("without the disease's total the figure stays, with no total", async () => {
    const { figures } = await gbdImported(databaseWith([PAIR], IMPORTED_AT), CHOICE);
    expect(figures?.get(KEY)?.total).toBeNull();
  });

  test("a total without the risk's own figure gives no figure", async () => {
    const { figures } = await gbdImported(databaseWith([TOTAL], IMPORTED_AT), CHOICE);
    expect(figures?.size).toBe(0);
  });

  const nearMisses: readonly (readonly [string, Partial<Row>])[] = [
    ["another place", { locationId: 2 }],
    ["another year", { year: 2020 }],
    ["another sex", { sexId: 1 }],
    ["another age", { ageId: AGE_STANDARDISED }],
    ["deaths, not healthy years lost", { measureId: 1 }],
    ["a number, not a rate", { metricId: 1 }],
  ];
  for (const [what, change] of nearMisses) {
    test(`a row for ${what} is never used instead`, async () => {
      const near = [PAIR, TOTAL].map((row) => ({ ...row, ...change }));
      const alone = await gbdImported(databaseWith(near, IMPORTED_AT), CHOICE);
      expect(alone.figures?.size).toBe(0);
      const beside = await gbdImported(
        databaseWith([...near.map((row) => ({ ...row, val: 7 })), PAIR], IMPORTED_AT),
        CHOICE,
      );
      expect(beside.figures?.get(KEY)).toEqual({
        attributed: { val: 1000, lower: 800, upper: 1200 },
        total: null,
      });
    });
  }

  test("every pair of the view is looked up", async () => {
    const rows = POPULATION_PAIRS.map((pair) => ({
      ...PAIR,
      causeId: pair.cause,
      reiId: pair.risk,
    }));
    const { figures } = await gbdImported(databaseWith(rows, IMPORTED_AT), CHOICE);
    expect([...(figures?.keys() ?? [])]).toEqual(
      POPULATION_PAIRS.map((pair) => figureKey(pair.risk, pair.cause)),
    );
  });

  test("the age id, not its words, decides whether a share is shown", async () => {
    const sizeFor = async (ageId: number) => {
      const rows = [PAIR, TOTAL].map((row) => ({ ...row, ageId }));
      const imported = await gbdImported(databaseWith(rows, IMPORTED_AT), {
        ...CHOICE,
        ageId,
      });
      expect(imported.selection?.ageStandardised).toBe(ageId === AGE_STANDARDISED);
      const view = populationView(imported);
      if (view.kind !== "view") throw new Error(view.message);
      return view.links[0]?.size;
    };
    expect(await sizeFor(ALL_AGES)).toContain("about 25 in 100");
    expect(await sizeFor(AGE_STANDARDISED)).not.toContain("in 100 of");
  });
});
