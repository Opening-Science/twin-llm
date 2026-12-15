import { expect, test } from "bun:test";

import { type ActivityInterval } from "@/packages/query-tools/replay/activity-intervals";

import { activityRangeMetric } from "./activity-range";

const at = (time: string) => Date.parse(`2026-10-27T${time}:00Z`);
const interval = (
  level: ActivityInterval["level"],
  from: string,
  to: string,
  source: ActivityInterval["source"] = "Oura",
): ActivityInterval => ({ source, level, startMs: at(from), endMs: at(to) });

test("adds up each day's minutes per level, overlaps once, and leaves days without levels empty", () => {
  const byDay: Record<string, readonly ActivityInterval[]> = {
    "2026-10-27": [
      interval("light", "09:00", "09:20", "Google Health"),
      interval("light", "09:10", "09:30"),
      interval("moderate", "12:30", "13:15"),
      interval("vigorous", "18:00", "18:45"),
    ],
  };
  const metric = activityRangeMetric(
    ["2026-10-26", "2026-10-27"],
    (day) => byDay[day] ?? [],
  );
  expect(metric).toMatchObject({
    id: "activity",
    unit: "min",
    aggregation: "sum",
    source: "Google Health, Oura",
    values: [null, 120],
  });
  expect(metric?.parts?.map(({ label, values }) => [label, values])).toEqual([
    ["Light", [null, 30]],
    ["Moderate", [null, 45]],
    ["Vigorous", [null, 45]],
  ]);
});

test("time Oura and Google Health both report counts once, at the higher level", () => {
  const metric = activityRangeMetric(["2026-10-27"], () => [
    // The same 45 minutes from both sources, at different levels.
    interval("moderate", "12:30", "13:15"),
    interval("light", "12:30", "13:15", "Google Health"),
    // Partly overlapping: Google's light hour around Oura's vigorous half hour.
    interval("light", "17:45", "18:45", "Google Health"),
    interval("vigorous", "18:00", "18:30"),
  ]);
  expect(metric?.values).toEqual([45 + 60]);
  expect(metric?.parts?.map(({ label, values }) => [label, values])).toEqual([
    ["Light", [30]],
    ["Moderate", [45]],
    ["Vigorous", [30]],
  ]);
});

test("a range without any timed activity has no Activity measure", () => {
  expect(activityRangeMetric(["2026-10-26"], () => [])).toBeNull();
});
