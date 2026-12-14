import {
  type ActivityInterval,
  type ActivityLevel,
} from "@/packages/query-tools/replay/activity-intervals";

import {
  ACTIVITY_CHART_ID,
  ACTIVITY_DETAILS,
  ACTIVITY_LEVELS,
} from "../charts/activity-chart";
import { type RangeMetric } from "./range-metrics";

const MINUTE = 60_000;

/**
 * Minutes at each level across all sources. Time covered more than once (Oura
 * and Google Health both on, or one source's overlapping intervals) counts
 * once, at the highest level reported for it, so a day never adds up to more
 * minutes than it had.
 */
const minutesByLevel = (
  intervals: readonly ActivityInterval[],
): Record<ActivityLevel, number> => {
  const minutes: Record<ActivityLevel, number> = { light: 0, moderate: 0, vigorous: 0 };
  const edges = [
    ...new Set(intervals.flatMap(({ startMs, endMs }) => [startMs, endMs])),
  ].sort((a, b) => a - b);
  for (let i = 1; i < edges.length; i++) {
    const from = edges[i - 1]!;
    const to = edges[i]!;
    const covering = intervals.filter(
      ({ startMs, endMs }) => startMs <= from && to <= endMs,
    );
    // ACTIVITY_LEVELS runs highest first.
    const level = ACTIVITY_LEVELS.find((one) => covering.some((it) => it.level === one));
    if (level) minutes[level] += (to - from) / MINUTE;
  }
  return minutes;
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
  const minutes = perDay.map((intervals) =>
    intervals.length === 0 ? null : minutesByLevel(intervals),
  );
  const parts = ACTIVITY_LEVELS.map((level) => ({
    label: ACTIVITY_DETAILS[level].label,
    color: ACTIVITY_DETAILS[level].color,
    values: minutes.map((day) => (day === null ? null : day[level])),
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
