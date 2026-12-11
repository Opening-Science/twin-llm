import { type ActivityInterval } from "@/packages/query-tools/replay/activity-intervals";

import {
  ACTIVITY_CHART_ID,
  ACTIVITY_DETAILS,
  ACTIVITY_LEVELS,
} from "../charts/activity-chart";
import { type RangeMetric } from "./range-metrics";

const MINUTE = 60_000;

/** Minutes covered by the intervals, with overlaps counted once. */
const coveredMinutes = (intervals: readonly ActivityInterval[]): number => {
  let total = 0;
  let end = -Infinity;
  for (const { startMs, endMs } of [...intervals].sort((a, b) => a.startMs - b.startMs)) {
    if (endMs <= end) continue;
    total += endMs - Math.max(startMs, end);
    end = endMs;
  }
  return total / MINUTE;
};

/**
 * Activity across a range (#992): each day's minutes at each level, stacked
 * into one bar a day. A day with no timed levels has no value, not zero.
 * Null when no day in the range has any.
 */
export function activityRangeMetric(
  days: readonly string[],
  activityOf: (day: string) => readonly ActivityInterval[],
): RangeMetric | null {
  const perDay = days.map(activityOf);
  if (perDay.every((intervals) => intervals.length === 0)) return null;
  const parts = ACTIVITY_LEVELS.map((level) => ({
    label: ACTIVITY_DETAILS[level].label,
    color: ACTIVITY_DETAILS[level].color,
    values: perDay.map((intervals) =>
      intervals.length === 0
        ? null
        : coveredMinutes(intervals.filter((interval) => interval.level === level)),
    ),
  }));
  return {
    id: ACTIVITY_CHART_ID,
    label: "Activity",
    unit: "min",
    source: [...new Set(perDay.flat().map(({ source }) => source))].sort().join(", "),
    aggregation: "sum",
    provenance: "measured",
    system: "musculoskeletal",
    values: perDay.map((_, index) =>
      parts.every(({ values }) => values[index] === null)
        ? null
        : parts.reduce((sum, { values }) => sum + (values[index] ?? 0), 0),
    ),
    // Lightest at the bottom of each bar, vigorous on top.
    parts: [...parts].reverse(),
  };
}
