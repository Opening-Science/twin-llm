import { expect, test } from "bun:test";

import { DEMO_PERSON_A, demoReplayDays } from "@/packages/query-tools/replay/demo-days";

import { observationCharts } from "../charts/your-day-observations";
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
  // Ferritin has neither particles nor organ effects: still no card.
  expect(metrics.some(({ label }) => label === "Ferritin")).toBe(false);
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

test("removing a range card leaves no chart behind it to ask for effects", () => {
  const picked = metrics.filter(({ label }) => label === "Total cholesterol");
  expect(rangeDayCharts(picked, charts).map(({ label }) => label)).toEqual([
    "Total cholesterol",
  ]);
  expect(rangeDayCharts([], charts)).toEqual([]);
});
