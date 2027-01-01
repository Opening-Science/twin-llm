import type { WearableSource } from "@/features/wearables/dashboard-headings";
import {
  type LatestReading,
  newestLinkedReadings,
} from "@/features/wearables/latest-readings";
import type { LinkedFlags } from "@/features/wearables/linked-source";
import type { Summary } from "@/features/wearables/metric-utils";
import { formatDuration } from "@/infrastructure/charts/kit/format";
import {
  formatMeasure,
  formatMeasureCompact,
  formatMeasureNumber,
} from "@/infrastructure/format-measure";

import { recapDemoDays } from "../recap/recap-demo";

const SOURCE = "Synthetic person";

const clockLength = (minutes: number): string =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * The newest readings of Twin Recap's synthetic person, for Today and Health
 * in synthetic mode while nothing is linked, so the pages agree with the
 * Recap. Its own days and dates; a kind it has no value for (weight) is left
 * out. The pages say "Synthetic data" beside them, and personal mode never
 * asks for them.
 */
export const demoReadings = (): readonly LatestReading[] => {
  const twoWeeks = recapDemoDays().slice(-14);
  const day = twoWeeks.at(-1);
  if (!day) return [];
  const { date, sleepMinutes, restingHr, steps } = day;
  const common = { date, source: SOURCE };
  return [
    sleepMinutes === null
      ? null
      : {
          ...common,
          area: "sleep" as const,
          days: twoWeeks.map((each) => each.sleepMinutes),
          text: formatDuration(sleepMinutes),
          short: clockLength(sleepMinutes),
          measure: "Sleep: Duration",
          inBed: false,
          night: true,
        },
    restingHr === null
      ? null
      : {
          ...common,
          area: "heart" as const,
          days: twoWeeks.map((each) => each.restingHr),
          text: formatMeasure("heartRate", restingHr),
          short: formatMeasureNumber("heartRate", restingHr),
          measure: "Heart: Resting",
        },
    steps === null
      ? null
      : {
          ...common,
          area: "activity" as const,
          days: twoWeeks.map((each) => each.steps),
          text: formatMeasure("steps", steps),
          short: formatMeasureCompact("steps", steps),
          measure: "Activity: Steps",
        },
  ].filter((reading) => reading !== null);
};

/**
 * The newest reading of each kind for Today and Health. The synthetic person's
 * stand in only in synthetic mode with nothing linked, and `synthetic` makes
 * the page say so. In personal mode there are then none.
 */
export const pageReadings = ({
  linked,
  summaries,
  dataMode,
}: Readonly<{
  linked: LinkedFlags;
  summaries: Readonly<Record<WearableSource, Summary | null>>;
  dataMode: "synthetic" | "personal";
}>) => {
  const anyLinked = Object.values(linked).some(Boolean);
  const synthetic = !anyLinked && dataMode === "synthetic";
  return {
    anyLinked,
    synthetic,
    readings: synthetic ? demoReadings() : newestLinkedReadings(linked, summaries),
  };
};
