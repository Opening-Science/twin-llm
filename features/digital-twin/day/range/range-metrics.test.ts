import { describe, expect, test } from "bun:test";

import { DEMO_PERSON_A, demoReplayDays } from "@/packages/query-tools/replay/demo-days";

import { demoRangeDefaults, demoRangeMetrics } from "../data/your-day-demo-range";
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
    expect(metrics.some(({ label }) => label === "Ferritin")).toBe(false);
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

describe("the range's picker", () => {
  test("offers each measure under its organ system, ready to add", () => {
    const catalog = rangePickerCatalog(metrics);
    expect(catalog.entries).toHaveLength(metrics.length);
    expect(catalog.entries.every((entry) => entry.chartId === entry.id)).toBe(true);
    expect(catalog.categories.length).toBeGreaterThan(0);
    expect(catalog.charts).toEqual([]);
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
