import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

import { importGbdChunks, sha256Of } from "@/packages/gbd-local/import-chunks";
import {
  clearGbdStore,
  liveDatabase,
  requireEmptyGbdStore,
  runLive,
} from "@/packages/gbd-local/made-up-overlap.test-helpers";
import { gbdImportStore } from "@/packages/gbd-local/store";

import { figureKey, POPULATION_PAIRS, populationView } from "./population";
import { gbdImported, type PopulationChoice } from "./population-store";

/**
 * What the population view reads from a real Postgres, after a real import of
 * SYNTHETIC files. No value here is an IHME estimate.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test packages/health-map-sources/population-store.live.test.ts
 */

const HEADER =
  "measure_id,measure_name,location_id,location_name,sex_id,sex_name,age_id,age_name,cause_id,cause_name,rei_id,rei_name,metric_id,metric_name,year,val,upper,lower";

type Line = Readonly<{
  measure: string;
  location: string;
  sex: string;
  age: string;
  cause: number;
  risk: number | null;
  metric: string;
  year: number;
  values: string;
}>;

const ALL_AGES = `22,"All ages"`;
const AGE_STANDARDISED = `27,"Age-standardized"`;

/** High blood pressure and ischaemic heart disease, for the chosen group. */
const PAIR: Line = {
  measure: "2,DALYs",
  location: `94,"Switzerland"`,
  sex: "3,Both",
  age: ALL_AGES,
  cause: 493,
  risk: 107,
  metric: "3,Rate",
  year: 2021,
  values: "1000.5,1200.25,800.75",
};
/** The disease's own total: the same group with no risk. */
const TOTAL: Line = { ...PAIR, risk: null, values: "4002,4500,3500" };

const csv = (lines: readonly Line[]): string =>
  [
    HEADER,
    ...lines.map((line) =>
      [
        line.measure,
        line.location,
        line.sex,
        line.age,
        `${line.cause},"Synthetic cause ${line.cause}"`,
        line.risk === null ? "," : `${line.risk},"Synthetic risk ${line.risk}"`,
        line.metric,
        line.year,
        line.values,
      ].join(","),
    ),
    "",
  ].join("\n");

const CHOICE: PopulationChoice = {
  locationId: 94,
  sexId: 3,
  ageId: 22,
  year: 2021,
  words: { place: "Switzerland", year: 2021, sex: "both sexes", age: "all ages" },
};
const KEY = figureKey(107, 493);
const ATTRIBUTED = { val: 1000.5, lower: 800.75, upper: 1200.25 };

describe.skipIf(!runLive)("population view on a real GBD store (RUN_LIVE=1)", () => {
  const db = liveDatabase();
  const load = async (lines: readonly Line[], fileName: string): Promise<string> => {
    const bytes = new TextEncoder().encode(csv(lines));
    const sha256 = sha256Of(bytes);
    const outcome = await importGbdChunks(
      { sha256, fileName },
      [bytes],
      gbdImportStore(db),
    );
    expect(outcome).toMatchObject({ kind: "imported", rowCount: lines.length });
    return sha256;
  };

  beforeAll(() => requireEmptyGbdStore(db));
  afterEach(() => clearGbdStore(db));
  afterAll(() => db.$disconnect());

  test("an empty store has no import day, no ids and no figures", async () => {
    const imported = await gbdImported(db, CHOICE);
    expect(imported).toMatchObject({ causeIds: [], riskIds: [], importedOn: null });
    expect(imported.figures?.size).toBe(0);
  });

  test("a pair's rate and range come with the disease's own total", async () => {
    await load([TOTAL, PAIR], "pair.csv");
    const imported = await gbdImported(db, CHOICE);
    expect(imported).toMatchObject({ causeIds: [493], riskIds: [107] });
    expect([...(imported.figures ?? [])]).toEqual([
      [KEY, { attributed: ATTRIBUTED, total: { val: 4002, lower: 3500, upper: 4500 } }],
    ]);
  });

  test("the risk's figure and the disease's total may come from two files", async () => {
    await load([PAIR], "risk.csv");
    const before = await gbdImported(db, CHOICE);
    expect(before.figures?.get(KEY)).toEqual({ attributed: ATTRIBUTED, total: null });
    await load([TOTAL], "cause.csv");
    const after = await gbdImported(db, CHOICE);
    expect(after.figures?.get(KEY)?.total?.val).toBe(4002);
  });

  test("a total alone, or rows for another group, give no figure", async () => {
    const nearMisses: readonly Partial<Line>[] = [
      { location: `81,"Germany"` },
      { year: 2020 },
      { sex: "1,Male" },
      { age: AGE_STANDARDISED },
      { measure: "1,Deaths" },
      { metric: "1,Number" },
    ];
    await load(
      [TOTAL, ...nearMisses.map((change) => ({ ...PAIR, ...change }))],
      "near.csv",
    );
    expect((await gbdImported(db, CHOICE)).figures?.size).toBe(0);
  });

  test("every pair of the view is found", async () => {
    await load(
      POPULATION_PAIRS.map(({ risk, cause }) => ({ ...PAIR, risk, cause })),
      "pairs.csv",
    );
    expect([...((await gbdImported(db, CHOICE)).figures?.keys() ?? [])]).toEqual(
      POPULATION_PAIRS.map(({ risk, cause }) => figureKey(risk, cause)),
    );
  });

  test("a share is shown for all ages, not for an age-standardised rate", async () => {
    await load(
      [PAIR, TOTAL].flatMap((line) => [line, { ...line, age: AGE_STANDARDISED }]),
      "ages.csv",
    );
    const sizeFor = async (ageId: number) => {
      const view = populationView(await gbdImported(db, { ...CHOICE, ageId }));
      if (view.kind !== "view") throw new Error(view.message);
      return view.links[0]?.size;
    };
    expect(await sizeFor(22)).toContain("about 25 in 100");
    expect(await sizeFor(27)).not.toContain("in 100 of");
  });

  test("the import day is the latest import's, in UTC", async () => {
    const older = await load([PAIR], "older.csv");
    const newer = await load([TOTAL], "newer.csv");
    const importedAt = (sha256: string, time: string) =>
      db.gbdImport.update({ where: { sha256 }, data: { importedAt: new Date(time) } });
    await importedAt(older, "2026-12-01T12:00:00Z");
    await importedAt(newer, "2026-12-20T23:30:00Z");
    expect((await gbdImported(db, null)).importedOn).toBe("2026-12-20");
    await importedAt(older, "2026-12-21T00:30:00Z");
    expect((await gbdImported(db, null)).importedOn).toBe("2026-12-21");
  });
});
