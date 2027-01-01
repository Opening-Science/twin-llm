import { formatDuration } from "@/infrastructure/charts/kit/format";
import {
  formatMeasure,
  formatMeasureCompact,
  formatMeasureNumber,
} from "@/infrastructure/format-measure";

import { SOURCE_LABEL, type WearableSource } from "./dashboard-headings";
import { SOURCE_SERIES } from "./kit-cards";
import { linkedSources, type LinkedFlags } from "./linked-source";
import { pointsByPrefix, type Summary } from "./metric-utils";

/**
 * The newest reading of each kind, for the top of Today and the tiles on
 * Health. Which metric stands for a kind is the chart cards' own choice
 * (`SOURCE_SERIES`), so the two never disagree. A kind with no reading is left
 * out: nothing is filled in, and no value is judged. Pure.
 */

export type ReadingArea = "sleep" | "heart" | "activity" | "weight";

export type LatestReading = Readonly<{
  area: ReadingArea;
  /** With its unit: "7 hr 24 min", "58 bpm". */
  text: string;
  /** Short enough for a circle: "7:24", "58". */
  short: string;
  /** What exactly was measured, as on its chart card. */
  measure: string;
  /** Sleep only: WHOOP gives the time in bed, Oura the time asleep. */
  inBed?: boolean;
  /** The day the source gives it; for sleep, the day of waking. */
  date: string;
  source: string;
}>;

const clockLength = (minutes: number): string => {
  const whole = Math.round(minutes);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const WEIGHT_PREFIX = "google.weight";

export const latestReadings = (
  source: WearableSource,
  summary: Summary,
): readonly LatestReading[] => {
  const series = SOURCE_SERIES[source];
  const newest = (prefix: string | undefined) =>
    prefix === undefined ? undefined : pointsByPrefix(summary.metrics, prefix).at(-1);
  const from = SOURCE_LABEL[source];
  const sleep = newest(series.sleep?.prefix);
  const heart = newest(series.heart?.prefix);
  const steps = newest(series.steps?.prefix);
  // A weight in another unit keeps that unit, so only kilograms are read here.
  const kilograms = summary.metrics.filter(({ unit }) => unit === "kg");
  const weight =
    source === "google-health"
      ? pointsByPrefix(kilograms, WEIGHT_PREFIX).at(-1)
      : undefined;
  return [
    sleep && {
      area: "sleep" as const,
      text: formatDuration(sleep.value),
      short: clockLength(sleep.value),
      measure: series.sleep!.label,
      inBed: source === "whoop",
      date: sleep.date,
      source: from,
    },
    heart && {
      area: "heart" as const,
      text: formatMeasure("heartRate", heart.value),
      short: formatMeasureNumber("heartRate", heart.value),
      measure: series.heart!.label,
      date: heart.date,
      source: from,
    },
    steps && {
      area: "activity" as const,
      text: formatMeasure("steps", steps.value),
      short: formatMeasureCompact("steps", steps.value),
      measure: series.steps!.label,
      date: steps.date,
      source: from,
    },
    weight && {
      area: "weight" as const,
      text: formatMeasure("massKg", weight.value),
      short: formatMeasureNumber("massKg", weight.value),
      measure: "Weight",
      date: weight.date,
      source: from,
    },
  ].filter((reading) => reading !== undefined);
};

const ORDER: readonly ReadingArea[] = ["sleep", "heart", "activity", "weight"];

/**
 * For each kind, the newest reading among the linked wearables, each with its
 * own source: no single wearable gives all four. On the same day the first in
 * the pages' usual order is taken. Values are never averaged or combined.
 */
export const newestLinkedReadings = (
  linked: LinkedFlags,
  summaries: Readonly<Record<WearableSource, Summary | null>>,
): readonly LatestReading[] => {
  const all = linkedSources(linked).flatMap((source) => {
    const summary = summaries[source];
    return summary ? latestReadings(source, summary) : [];
  });
  return ORDER.flatMap((area) => {
    const ofArea = all.filter((reading) => reading.area === area);
    const newest = ofArea.reduce<LatestReading | undefined>(
      (best, each) => (best && best.date >= each.date ? best : each),
      undefined,
    );
    return newest ? [newest] : [];
  });
};
