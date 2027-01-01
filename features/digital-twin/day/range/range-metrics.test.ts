import { describe, expect, test } from "bun:test";

import { DEMO_PERSON_A, demoReplayDays } from "@/packages/query-tools/replay/demo-days";
import { localClock } from "@/packages/query-tools/replay/local-time";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import {
  type YourDayChartDefinition,
  type YourDayChartId,
} from "../charts/your-day-charts";
import { type DayObservation, observationMeasure } from "../charts/your-day-observations";
import { buildPickerCatalog, type PickerEntry } from "../charts/your-day-picker-catalog";
import { demoRangeDefaults, demoRangeMetrics } from "../data/your-day-demo-range";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { presetRange, selectionDays } from "../time-selection";
import {
  defaultRangeCharts,
  rangePickerCatalog,
  type RangeMetric,
} from "./range-metrics";

const days = selectionDays(presetRange("2026-10-29", 10));
const history = demoReplayDays(DEMO_PERSON_A);
const scores = days.map((_, index) => (index === 2 ? null : 80 + index));
const metrics = demoRangeMetrics(history, days, scores);
const byId = (id: string) => metrics.find((metric) => metric.id === id);

describe("the demo's measures over a range", () => {
  test("each carries its single-day chart's colour category", () => {
    expect(byId("resting_heart_rate")?.category).toBe("heart");
    expect(byId("hrv_rmssd")?.category).toBe("hrv");
    expect(byId("heart_rate")?.category).toBe("heart");
    expect(byId("steps")?.category).toBe("steps");
    const glucose = metrics.filter(
      ({ id }) => id === "glucose" || id === "blood_glucose",
    );
    expect(glucose.length).toBeGreaterThan(0);
    for (const one of glucose) expect(one.category).toBe("glucose");
  });

  test("keep a single day's chart ids, one value per day", () => {
    expect(metrics.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        "sleep",
        "heart_rate",
        "steps",
        "resting_heart_rate",
        "hrv_rmssd",
        "glucose",
      ]),
    );
    for (const metric of metrics) expect(metric.values).toHaveLength(days.length);
    expect(byId("sleep")?.values).toEqual(scores);
  });

  test("steps add up to the day cards' total; nights read once; a day without readings stays empty", () => {
    const steps = byId("steps");
    expect(steps?.aggregation).toBe("sum");
    expect(steps?.values[days.indexOf("2026-10-27")]).toBe(18695);
    expect(byId("resting_heart_rate")?.aggregation).toBe("last");
    expect(byId("heart_rate")?.aggregation).toBe("mean");
    expect(byId("heart_rate")?.values[days.indexOf("2026-10-22")]).toBeNull();
  });

  test("LDL and CRP have a morning result each recorded day, the reference day's as before", () => {
    const ldl = metrics.find(({ label }) => label === "LDL cholesterol");
    const crp = metrics.find(({ label }) => label === "C-reactive protein");
    const reference = days.indexOf("2026-10-27");
    expect(ldl?.values[reference]).toBe(132);
    expect(crp?.values[reference]).toBe(9);
    // CRP rises towards the reference day and falls after it.
    expect(crp!.values[reference - 3]!).toBeLessThan(crp!.values[reference]!);
    expect(crp!.values[reference + 2]!).toBeLessThan(crp!.values[reference]!);
    // Nothing was recorded on the 22nd, so there is no lab result either.
    expect(ldl?.values[days.indexOf("2026-10-22")]).toBeNull();
    // Ferritin is a lab with a result too: a card, as on a single day.
    expect(metrics.some(({ label }) => label === "Ferritin")).toBe(true);
  });

  test("each measure names the atlas organs its single day's chart maps to", () => {
    expect(byId("glucose")?.organs).toEqual(["pancreas"]);
    expect(byId("resting_heart_rate")?.organs).toEqual(["heart"]);
    expect(byId("sleep")?.organs).toContain("brain");
    expect(byId("steps")?.organs).toEqual([]);
  });

  test("a demo range opens on sleep, resting heart rate, steps and the three particle sources", () => {
    const ldl = metrics.find(({ label }) => label === "LDL cholesterol")!.id;
    const crp = metrics.find(({ label }) => label === "C-reactive protein")!.id;
    expect(demoRangeDefaults(metrics)).toEqual([
      "sleep",
      "resting_heart_rate",
      "steps",
      "glucose",
      ldl,
      crp,
    ]);
  });

  test("each measure says where its numbers come from, for the card's info button", () => {
    expect(byId("sleep")?.provenance).toBe("derived");
    expect(byId("steps")?.provenance).toBe("measured");
    expect(metrics.find(({ label }) => label === "LDL cholesterol")?.provenance).toBe(
      "measured",
    );
  });

  test("Activity is each day's timed minutes, stacked by level, and not a default card", () => {
    const activity = byId("activity");
    expect(activity).toMatchObject({ unit: "min", aggregation: "sum" });
    expect(activity?.parts?.map(({ label }) => label)).toEqual([
      "Light",
      "Moderate",
      "Vigorous",
    ]);
    activity?.values.forEach((total, index) => {
      const parts = activity.parts!.map(({ values }) => values[index] ?? null);
      if (total === null) expect(parts).toEqual([null, null, null]);
      else expect(parts.reduce<number>((sum, one) => sum + (one ?? 0), 0)).toBe(total);
    });
    expect(activity?.values.some((total) => total !== null)).toBe(true);
    expect(demoRangeDefaults(metrics)).not.toContain("activity");
  });

  test("outside the record there is nothing to pick", () => {
    const later = selectionDays(presetRange("2027-03-01", 5));
    expect(
      demoRangeMetrics(
        history,
        later,
        later.map(() => null),
      ),
    ).toEqual([]);
  });
});

test("a lab's and a night's reading carry their time, a total or an average none", () => {
  const ldl = metrics.find(({ label }) => label === "LDL cholesterol")!;
  const reference = days.indexOf("2026-10-27");
  // The reference day's blood draw is at 08:40, local time.
  const zone = history.find(({ day }) => day === "2026-10-27")!.time_zone;
  expect(localClock(new Date(ldl.times![reference]!), zone)).toMatchObject({
    day: "2026-10-27",
    time: "08:40",
  });
  // Each time falls on its own day, and only where there is a value.
  ldl.values.forEach((value, index) =>
    expect(ldl.times![index] === null).toBe(value === null),
  );
  const resting = metrics.find(({ id }) => id === "resting_heart_rate")!;
  expect(resting.times?.some((at) => at !== null)).toBe(true);
  expect(metrics.find(({ id }) => id === "steps")!.times).toBeUndefined();
});

describe("the range's picker", () => {
  test("offers each measure under its organ system, ready to add", () => {
    const catalog = rangePickerCatalog(metrics);
    expect(catalog.entries).toHaveLength(metrics.length);
    expect(catalog.entries.every((entry) => entry.chartId === entry.id)).toBe(true);
    expect(catalog.categories.length).toBeGreaterThan(0);
    expect(catalog.charts).toEqual([]);
  });

  test("lists the same biomarkers as a single day, offering those the range has", () => {
    const loaded = yourDayReplayFixtures(days);
    const day = buildPickerCatalog(
      history.filter(({ day: one }) => days.includes(one)),
      undefined,
      loaded.flatMap(({ observations }) => observations ?? []),
      { sleepChart: true },
    );
    const catalog = rangePickerCatalog(metrics, day);
    // Every entry of the day's list, in its order, then nothing the range lacks.
    expect(catalog.entries.slice(0, day.entries.length).map(({ id }) => id)).toEqual(
      day.entries.map(({ id }) => id),
    );
    // The Anchor catalogue's labs without a chart stay listed, disabled, as on a day.
    expect(day.entries.filter(({ chartId }) => chartId === null).length).toBeGreaterThan(
      50,
    );
    // Each of the range's measures can be added once, under its range id.
    const offered = catalog.entries.flatMap(({ chartId }) => (chartId ? [chartId] : []));
    expect(new Set(offered)).toEqual(new Set(metrics.map(({ id }) => id)));
    expect(offered).toHaveLength(new Set(offered).size);
    expect(
      catalog.entries.find(({ label }) => label === "Ferritin")?.chartId,
    ).not.toBeNull();
    // A day's chart the range has no measure for is shown, disabled, saying why.
    const without = rangePickerCatalog(
      metrics.filter(({ label }) => label !== "Ferritin"),
      day,
    );
    expect(without.entries.find(({ label }) => label === "Ferritin")).toMatchObject({
      chartId: null,
      unavailableReason: YOUR_DAY_COPY.chartPicker.noRangeReadings,
    });
  });

  test("two of the day's charts of one range measure: the first is offered, the second names it", () => {
    const metric = metrics.find(({ label }) => label === "Ferritin")!;
    const entry = (id: YourDayChartId, label: string): PickerEntry => ({
      id,
      chartId: id,
      label,
      unit: metric.unit || null,
      category: "Blood",
      provider: "Lab",
      description: "",
      search: label,
    });
    // Both charts read the same measure, so a person's own range measure maps to both.
    const row = {
      source: "lab",
      codeSystem: "http://loinc.org",
      code: "2276-4",
      label: "Ferritin",
      unit: "ng/mL",
      timing: "observation",
    } as DayObservation;
    const catalog = rangePickerCatalog(
      [{ ...metric, id: "observations:own-ferritin", measure: observationMeasure(row) }],
      {
        entries: [
          entry("observations:ferritin-a", "Ferritin"),
          entry("observations:ferritin-b", "Ferritin (lab B)"),
        ],
        charts: ["observations:ferritin-a", "observations:ferritin-b"].map(
          (id) => ({ id, observations: [row] }) as unknown as YourDayChartDefinition,
        ),
      },
    );
    expect(catalog.entries[0]).toMatchObject({ chartId: "observations:own-ferritin" });
    expect(catalog.entries[1]).toMatchObject({
      chartId: null,
      unavailableReason: YOUR_DAY_COPY.chartPicker.sameRangeMeasure("Ferritin"),
    });
    expect(catalog.entries).toHaveLength(2);
  });

  test("starts on the preferred measures it has, else the first few", () => {
    expect(defaultRangeCharts(metrics, ["steps", "glucose"])).toEqual([
      "steps",
      "glucose",
    ]);
    const own = metrics.slice(0, 5) as readonly RangeMetric[];
    expect(defaultRangeCharts(own, ["observations:none"])).toEqual(
      own.slice(0, 4).map(({ id }) => id),
    );
  });
});
