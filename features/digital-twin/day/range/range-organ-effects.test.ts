import { expect, test } from "bun:test";

import { DEMO_PERSON_A, demoReplayDays } from "@/packages/query-tools/replay/demo-days";
import { localClock } from "@/packages/query-tools/replay/local-time";

import { ACTIVITY_CHART_ID } from "../charts/activity-chart";
import { SLEEP_CHART_ID } from "../charts/your-day-charts";
import { observationCharts } from "../charts/your-day-observations";
import { buildPickerCatalog } from "../charts/your-day-picker-catalog";
import { demoRangeMetrics } from "../data/your-day-demo-range";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { presetRange, selectionDays } from "../time-selection";
import { rangeDayCharts } from "./range-metrics";

const days = selectionDays(presetRange("2026-10-29", 10));
const metrics = demoRangeMetrics(
  demoReplayDays(DEMO_PERSON_A),
  days,
  days.map(() => 80),
);
const loaded = yourDayReplayFixtures(days);
const charts = observationCharts(
  loaded.flatMap(({ observations }) => observations ?? []),
);

test("the demo range offers the labs with organ effects as cards, with several results", () => {
  const sodium = metrics.find(({ label }) => label === "Sodium");
  expect(sodium).toBeDefined();
  expect(sodium!.values.filter((value) => value !== null).length).toBeGreaterThan(1);
  // Every lab with a result is offered, as on a single day, animated or not.
  expect(metrics.some(({ label }) => label === "Ferritin")).toBe(true);
});

test("a range card's chart gives organ effects on the days it has results, and only then", () => {
  const sodium = metrics.filter(({ label }) => label === "Sodium");
  const [chart] = rangeDayCharts(sodium, charts);
  expect(chart?.organCues).toBeDefined();
  const withEffects = loaded.filter(
    ({ chartData }) => chart!.organCues!(chartData, { carry: true }).length > 0,
  );
  const withResults = loaded.filter(({ chartData }) =>
    chart!.observations!.some(({ day }) => day === chartData.day.day),
  );
  expect(withEffects.map(({ selection }) => selection.day)).toEqual(
    withResults.map(({ selection }) => selection.day),
  );
  expect(withEffects.length).toBeGreaterThan(1);
});

test("Sleep, Activity, heart-rate and glucose cards drive the range's halos, and only while they are picked", () => {
  const catalog = buildPickerCatalog(
    loaded.map(({ chartData }) => chartData.day),
    undefined,
    loaded.flatMap(({ observations }) => observations ?? []),
    {
      sleepChart: true,
      activity: loaded.flatMap(({ chartData }) => chartData.activity ?? []),
    },
  );
  const halos = (picked: readonly string[]) =>
    rangeDayCharts(
      metrics.filter(({ id }) => picked.includes(id)),
      catalog.charts,
    ).flatMap(({ glowCues }) =>
      glowCues ? loaded.flatMap(({ chartData }) => glowCues(chartData)) : [],
    );
  expect(halos([SLEEP_CHART_ID]).length).toBeGreaterThan(0);
  expect(halos([ACTIVITY_CHART_ID]).length).toBeGreaterThan(0);
  for (const [id, group] of [
    ["heart_rate", "heart"],
    ["glucose", "pancreas"],
  ] as const) {
    const cues = halos([id]);
    expect(cues.length).toBeGreaterThan(0);
    expect(cues.every(({ groups }) => groups?.includes(group))).toBe(true);
  }
  // Removed cards: no halo left running.
  expect(halos([])).toEqual([]);
  expect(halos(["steps"])).toEqual([]);
});

test("removing a range card leaves no chart behind it to ask for effects", () => {
  const picked = metrics.filter(({ label }) => label === "Total cholesterol");
  expect(rangeDayCharts(picked, charts).map(({ label }) => label)).toEqual([
    "Total cholesterol",
  ]);
  expect(rangeDayCharts([], charts)).toEqual([]);
});

test("the demo's evening SpO2 spot check sweeps the lungs and sends a wave from the heart", () => {
  const spo2 = metrics.find(({ label }) => /oxygen saturation/i.test(label));
  expect(spo2).toBeDefined();
  const [chart] = rangeDayCharts([spo2!], charts);
  const day = loaded.find(({ selection }) => selection.day === "2026-10-27")!;
  const cues = chart!.organCues!(day.chartData, {});
  expect(cues.map(({ effect, groups, from }) => [effect, groups, from])).toEqual([
    ["sweep", ["lung"], undefined],
    ["wave", ["bloodvasculature"], "heart"],
  ]);
  const zone = day.selection.time_zone;
  expect(localClock(new Date(cues[0]!.startMs), zone).time).toBe("19:30");
});
