"use client";

import { useMemo } from "react";

import { type ActivityInterval } from "@/packages/query-tools/replay/activity-intervals";

import { ACTIVITY_DETAILS, ACTIVITY_LEVELS } from "./activity-chart";
import { YourDayIntervalChart } from "./your-day-interval-chart";

const LANE_DETAILS = {
  light: { ...ACTIVITY_DETAILS.light, seekLabel: "Light activity" },
  moderate: { ...ACTIVITY_DETAILS.moderate, seekLabel: "Moderate activity" },
  vigorous: { ...ACTIVITY_DETAILS.vigorous, seekLabel: "Vigorous activity" },
};

export function YourDayActivityChart({
  intervals,
  synthetic,
  onRemove,
}: Readonly<{
  intervals: readonly ActivityInterval[];
  synthetic: boolean;
  onRemove: () => void;
}>) {
  const rows = useMemo(
    () =>
      intervals.map(({ level, source, startMs, endMs }) => ({
        id: `${source}:${level}:${startMs}:${endMs}`,
        lane: level,
        source,
        startMs,
        endMs,
      })),
    [intervals],
  );
  return (
    <YourDayIntervalChart
      label="Activity"
      category="steps"
      sentence={synthetic ? "Synthetic activity levels" : "Recorded activity levels"}
      emptyNote="No timed activity levels for this date."
      laneOrder={ACTIVITY_LEVELS}
      laneDetails={LANE_DETAILS}
      intervals={rows}
      onRemove={onRemove}
    />
  );
}
