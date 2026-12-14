import { expect, test } from "bun:test";

import { demoActivityObservations } from "@/packages/query-tools/replay/demo-days";
import { activityIntervals } from "@/packages/query-tools/replay/activity-intervals";

import { createActiveGlowSelector } from "../../replay/replay-glow-cues";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { activityChart } from "./activity-chart";
import { buildPickerCatalog } from "./your-day-picker-catalog";

test("the shared demo provides actual Oura and Google Health fields and all three Activity halos", () => {
  const fixtures = yourDayReplayFixtures();
  const reference = fixtures.find(({ selection }) => selection.day === "2026-10-27");
  if (!reference) throw new Error("Missing reference day");
  const { chartData } = reference;
  const intervals = chartData.activity ?? [];
  expect(intervals.map(({ source, level }) => [source, level])).toEqual([
    ["Google Health", "light"],
    ["Oura", "moderate"],
    ["Oura", "vigorous"],
  ]);
  expect(demoActivityObservations(chartData.day)).toHaveLength(4);
  expect(
    fixtures.find(({ selection }) => selection.day === "2026-10-28")?.chartData.activity,
  ).toEqual([]);
  const catalog = buildPickerCatalog([chartData.day], [], [], { activity: intervals });
  expect(catalog.entries.find(({ id }) => id === "activity")).toMatchObject({
    chartId: "activity",
    label: "Activity",
    provider: "Google Health, Oura",
  });
  expect(
    buildPickerCatalog([chartData.day], [], []).charts.some(
      ({ id }) => id === "activity",
    ),
  ).toBe(false);
  const active = createActiveGlowSelector(activityChart([]).glowCues(chartData));
  for (const [index, color] of ["#94854B", "#9C790F", "#F2B705"].entries()) {
    const { startMs, endMs } = intervals[index]!;
    expect(active(startMs)).toMatchObject([{ color }]);
    expect(active(endMs)).toEqual([]);
  }
});

test("only timed positive activity levels qualify and overnight sessions are clipped", () => {
  const fixture = yourDayReplayFixtures().find(
    ({ selection }) => selection.day === "2026-10-27",
  );
  if (!fixture) throw new Error("Missing reference day");
  const [light, workout, , sedentary] = demoActivityObservations(fixture.chartData.day);
  if (!light || !workout || !sedentary) throw new Error("Missing activity observations");
  const start = "2026-10-26T23:30:00+01:00";
  const end = "2026-10-27T00:15:00+01:00";
  expect(
    activityIntervals(
      [
        { ...workout, effectivePeriod: { start, end } },
        { ...workout, effectivePeriod: { start: end, end: start } },
        { ...light, effectivePeriod: { start, end: "2026-10-27T00:15:00" } },
        sedentary,
      ],
      "2026-10-27",
      "Europe/Berlin",
    ),
  ).toEqual([
    {
      source: "Oura",
      level: "moderate",
      startMs: Date.parse("2026-10-27T00:00:00+01:00"),
      endMs: Date.parse(end),
    },
  ]);
});
