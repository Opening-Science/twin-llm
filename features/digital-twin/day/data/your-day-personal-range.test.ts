import { expect, mock, test } from "bun:test";

import { SYSTEMS } from "@open-twin/fhir-core";

import { type HistoryWindow } from "@/features/wearables/snapshot-history";
import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";

import { observationCharts } from "../charts/your-day-observations";
import { rangeDayCharts } from "../range/range-metrics";
import { particleSourceOptions } from "../replay/your-day-particle-model";
import {
  importedDayObservations,
  type ImportedDayObservation,
} from "./your-day-personal-observations";
import {
  RANGE_ROW_LIMIT,
  readPersonalRange,
  type PersonalRangeDeps,
} from "./your-day-personal-range";

const actor = "auth-actor";
const userId = "app-user";
const zone = "Europe/Berlin";
const days = ["2026-10-24", "2026-10-25", "2026-10-26"];

const row = (
  id: string,
  at: string,
  value: number,
  overrides: Partial<ImportedDayObservation> = {},
): ImportedDayObservation => ({
  id,
  datasetId: "stored-dataset",
  code: "8867-4",
  codeSystem: LOINC_SYSTEM,
  display: "Heart rate",
  value,
  unit: "/min",
  effectiveAt: new Date(at),
  effectivePrecision: "instant",
  ...overrides,
});

const dependencies = (
  pages: readonly (readonly ImportedDayObservation[])[],
  google: unknown = null,
) => {
  let call = 0;
  return {
    readPersonalObservationPage: mock(
      async (..._args: Parameters<PersonalRangeDeps["readPersonalObservationPage"]>) =>
        pages[call++] ?? [],
    ),
    getOuraHistoryBundle: mock(async (_userId: string, _window: HistoryWindow) => null),
    getWhoopHistoryBundle: mock(async (_userId: string, _window: HistoryWindow) => null),
    getGoogleHealthHistoryBundle: mock(
      async (_userId: string, _window: HistoryWindow) => google,
    ),
    append: mock(async (..._args: Parameters<PersonalRangeDeps["append"]>) => undefined),
  };
};

test("one number per measure per local day, gaps left empty, the read audited by count", async () => {
  const steps = { code: "55423-8", display: "Steps", unit: "{steps}" };
  const deps = dependencies(
    [
      [
        row("a", "2026-10-23T22:30:00Z", 60), // 00:30 on the 24th in Berlin
        row("b", "2026-10-24T12:00:00Z", 70),
        row("c", "2026-10-26T12:00:00Z", 80),
        row("d", "2026-10-24T08:00:00Z", 400, steps),
        row("e", "2026-10-24T09:00:00Z", 600, steps),
        row("f", "2026-10-28T12:00:00Z", 99), // outside the range
      ],
    ],
    {
      resourceType: "Bundle",
      entry: [
        {
          resource: {
            resourceType: "Observation",
            effectiveDateTime: "2026-10-25T07:00:00Z",
            code: { coding: [{ system: LOINC_SYSTEM, code: "8867-4" }] },
            valueQuantity: { value: 55, code: "/min" },
          },
        },
      ],
    },
  );
  const summary = await readPersonalRange(deps, actor, userId, days, zone);
  const heart = summary.metrics.find(
    (metric) => metric.label === "Heart rate" && metric.aggregation === "mean",
  );
  expect(heart?.values).toEqual([65, null, 80]);
  expect(heart?.organs).toEqual(["heart"]);
  const total = summary.metrics.find((metric) => metric.label === "Steps");
  expect(total?.aggregation).toBe("sum");
  expect(total?.values).toEqual([1000, null, null]);
  const synced = summary.metrics.find((metric) => metric.source === "Google Health");
  expect(synced?.values).toEqual([null, 55, null]);
  expect(summary.connected).toEqual(["Google Health"]);
  expect(summary.importedThrough).toBeNull();
  expect(deps.readPersonalObservationPage).toHaveBeenCalledTimes(1);
  expect(deps.readPersonalObservationPage).toHaveBeenCalledWith(
    userId,
    new Date("2026-10-23T22:00:00Z"),
    new Date("2026-10-27T00:00:00Z"),
    5000,
    null,
  );
  expect(deps.getGoogleHealthHistoryBundle).toHaveBeenCalledTimes(1);
  expect(deps.getGoogleHealthHistoryBundle).toHaveBeenCalledWith(userId, {
    from: "2026-10-24",
    to: "2026-10-26",
  });
  expect(deps.append).toHaveBeenCalledTimes(1);
  expect(deps.append.mock.calls[0]).toEqual([
    {
      actor,
      sessionId: actor,
      subjectRef: null,
      tool: "personal.read.day-range",
      args: { purpose: "day-range" },
      result: { rowCount: 7 },
      rowCount: 7,
    },
  ]);
  expect(JSON.stringify(summary)).not.toContain("stored-dataset");
});

test("reads page after page, and stops at the cap saying how far it got", async () => {
  const pageOf = (page: number) =>
    Array.from({ length: 5000 }, (_, index) =>
      row(
        `r${page}-${index}`,
        page < 10 ? "2026-10-24T12:00:00Z" : "2026-10-25T12:00:00Z",
        60,
      ),
    );
  const deps = dependencies(Array.from({ length: 30 }, (_, page) => pageOf(page)));
  const summary = await readPersonalRange(deps, actor, userId, days, zone);
  expect(deps.readPersonalObservationPage).toHaveBeenCalledTimes(RANGE_ROW_LIMIT / 5000);
  expect(deps.readPersonalObservationPage.mock.calls[1]?.[4]).toBe("r0-4999");
  expect(summary.importedThrough).toBe("2026-10-24");
  expect(summary.metrics[0]?.values).toEqual([60, null, null]);
});

test("an empty range reads nothing", async () => {
  const deps = dependencies([]);
  expect(await readPersonalRange(deps, actor, userId, [], zone)).toEqual({
    days: [],
    metrics: [],
    importedThrough: null,
    connected: [],
  });
  expect(deps.readPersonalObservationPage).not.toHaveBeenCalled();
  expect(deps.append).not.toHaveBeenCalled();
});

test("a range's own lab finds its single-day chart, so it drives the particles", async () => {
  const ldl = {
    datasetId: "lab-import",
    code: null,
    codeSystem: null,
    display: "LDL cholesterol",
    unit: "mg/dL",
  };
  const heart = row("h", "2026-10-24T08:00:00Z", 60);
  const lab = row("l", "2026-10-25T08:00:00Z", 130, ldl);
  // Two imports in the range read, only the lab on the day: numbered apart.
  const summary = await readPersonalRange(
    dependencies([[heart, lab]]),
    actor,
    userId,
    days,
    zone,
  );
  const metric = summary.metrics.find(({ label }) => label === "LDL cholesterol")!;
  const charts = observationCharts(importedDayObservations([lab], "2026-10-25", zone));
  expect(charts.map(({ id }) => id)).not.toContain(metric.id);
  const found = rangeDayCharts([metric], charts);
  expect(found.map(({ id }) => id)).toEqual(charts.map(({ id }) => id));
  expect(particleSourceOptions(found).ldl).toHaveLength(1);
  expect(JSON.stringify(summary)).not.toContain("lab-import");
});

test("a range shows total protein in g/L, as the day does, and LDL in mg/dL as before", async () => {
  const protein = {
    code: "2885-2",
    codeSystem: LOINC_SYSTEM,
    display: "Total protein",
    unit: "g/L",
  };
  const ldl = {
    code: "13457-7",
    codeSystem: LOINC_SYSTEM,
    display: "LDL cholesterol",
    unit: "g/L",
  };
  const summary = await readPersonalRange(
    dependencies([
      [
        row("p", "2026-10-25T08:00:00Z", 72, protein),
        row("l", "2026-10-25T08:00:00Z", 1.3, ldl),
      ],
    ]),
    actor,
    userId,
    days,
    zone,
  );
  const unit = (label: string) =>
    summary.metrics.find((metric) => metric.label === label)?.unit;
  expect(unit("Total protein")).toBe("g/L");
  expect(unit("LDL cholesterol")).toBe("mg/dL");
});

test("a read that fails partway is still audited, with the rows decrypted so far", async () => {
  const deps = dependencies([]);
  const first = Array.from({ length: 5000 }, (_, index) =>
    row(`r${index}`, "2026-10-24T12:00:00Z", 60),
  );
  let call = 0;
  deps.readPersonalObservationPage.mockImplementation(async () => {
    call += 1;
    if (call === 1) return first;
    throw new Error("page failed");
  });
  await expect(readPersonalRange(deps, actor, userId, days, zone)).rejects.toThrow(
    "page failed",
  );
  expect(deps.append).toHaveBeenCalledTimes(1);
  expect(deps.append.mock.calls[0]?.[0]).toMatchObject({ rowCount: 5000 });
});

test("connected timed activity levels become one Activity measure, counted in the audit", async () => {
  const google = {
    resourceType: "Bundle",
    entry: [
      {
        resource: {
          resourceType: "Observation",
          status: "final",
          code: {
            coding: [{ system: SYSTEMS.GOOGLE_HEALTH, code: "activity-level" }],
          },
          effectivePeriod: {
            start: "2026-10-25T07:15:00Z",
            end: "2026-10-25T07:45:00Z",
          },
          valueCodeableConcept: {
            coding: [{ system: SYSTEMS.GOOGLE_HEALTH, code: "VERY_ACTIVE" }],
          },
        },
      },
    ],
  };
  const deps = dependencies([], google);
  const summary = await readPersonalRange(deps, actor, userId, days, zone);
  const activity = summary.metrics.find(({ id }) => id === "activity");
  expect(activity).toMatchObject({ source: "Google Health", values: [null, 30, null] });
  expect(activity?.parts?.find(({ label }) => label === "Vigorous")?.values).toEqual([
    null,
    30,
    null,
  ]);
  expect(summary.connected).toEqual(["Google Health"]);
  expect(deps.append).toHaveBeenCalledWith(expect.objectContaining({ rowCount: 1 }));
});

test("a range card's colour: by measure, by code in any unit, by a device's name", async () => {
  const deps = dependencies([
    [
      row("bpm", "2026-10-24T12:00:00Z", 61, { unit: "bpm" }),
      row("whoop", "2026-10-24T12:00:00Z", 58, {
        code: null,
        codeSystem: null,
        display: "WHOOP cycle average heart rate",
        unit: "/min",
      }),
      row("oura", "2026-10-24T12:00:00Z", 52, {
        code: null,
        codeSystem: null,
        display: "Average Heart Rate During Sleep",
        unit: "/min",
      }),
      row("glucose", "2026-10-24T12:00:00Z", 5.4, {
        code: "15074-8",
        display: "A blood value",
        unit: "mmol/L",
      }),
      row("met", "2026-10-24T12:00:00Z", 120, {
        code: "high-activity-met-minutes",
        codeSystem: SYSTEMS.OURA,
        display: "High Activity MET Minutes",
        unit: "{MET-min}",
      }),
      row("deep", "2026-10-24T12:00:00Z", 38, {
        code: "deep-sleep-rmssd",
        codeSystem: SYSTEMS.GOOGLE_HEALTH,
        display: "Deep sleep RMSSD",
        unit: "ms",
      }),
      row("breath", "2026-10-24T12:00:00Z", 14, {
        code: "9279-1",
        display: "Respiratory rate",
        unit: "/min",
      }),
    ],
  ]);
  const summary = await readPersonalRange(deps, actor, userId, days, zone);
  const category = (label: string, unit?: string) =>
    summary.metrics.find(
      (metric) =>
        metric.label === label && (unit === undefined || metric.unit.includes(unit)),
    )?.category;
  expect(category("Heart rate")).toBe("heart");
  expect(category("WHOOP cycle average heart rate")).toBe("heart");
  expect(category("Average Heart Rate During Sleep")).toBe("heart");
  expect(category("A blood value")).toBe("glucose");
  expect(category("Respiratory rate")).toBe("vitals");
  expect(category("High Activity MET Minutes")).toBe("activity");
  expect(category("Deep sleep RMSSD")).toBe("hrv");
});
