import { formatDuration } from "@/infrastructure/charts/kit/format";
import {
  formatMeasure,
  formatMeasureCompact,
  formatMeasureNumber,
} from "@/infrastructure/format-measure";
import { metricDay } from "@/infrastructure/wearable-provenance";

import { SOURCE_LABEL, type WearableSource } from "./dashboard-headings";
import type { ChartPoint } from "./interactive-chart";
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
  /** Sleep only: the source calls it a night, so it can't be a nap. */
  night?: boolean;
  /** The day the source gives it; for sleep, the day of waking. */
  date: string;
  source: string;
  /**
   * The same measure on the last `LINE_DAYS` days up to `date`, oldest first,
   * for the small line on a tile; null on a day without one.
   */
  days: readonly (number | null)[];
}>;

const LINE_DAYS = 14;

const DAY_MS = 86_400_000;

/** One value per calendar day up to the last point, so a missing day stays a gap. */
const lastDays = (points: readonly ChartPoint[]): readonly (number | null)[] => {
  const last = points.at(-1);
  if (!last) return [];
  const values = new Map(points.map(({ date, value }) => [date, value]));
  const end = Date.parse(`${last.date}T00:00:00Z`);
  return Array.from({ length: LINE_DAYS }, (_, index) => {
    const day = new Date(end - (LINE_DAYS - 1 - index) * DAY_MS);
    return values.get(day.toISOString().slice(0, 10)) ?? null;
  });
};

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
  // WHOOP writes "unknown" for a row without a date. Such a row sorts after
  // every real day, so it would pass for the newest reading.
  const metrics = summary.metrics.filter((metric) => metricDay(metric) !== null);
  // Oura names a day's longest period the main sleep, even when that is a nap.
  // Where it says which periods were nights, only those are read, so a nap
  // never takes the place of the night before; an older sync can't tell.
  const nights = metrics.filter((metric) => "night" in metric && metric.night);
  const ofNights = (prefix: string | undefined) =>
    prefix === undefined ? [] : pointsByPrefix(nights, prefix);
  const pointsOf = (prefix: string | undefined) => {
    if (prefix === undefined) return [];
    const known = ofNights(prefix);
    return known.length > 0 ? known : pointsByPrefix(metrics, prefix);
  };
  const from = SOURCE_LABEL[source];
  const sleeps = pointsOf(series.sleep?.prefix);
  const hearts = pointsOf(series.heart?.prefix);
  const stepDays = pointsOf(series.steps?.prefix);
  // A weight in another unit keeps that unit, so only kilograms are read here.
  const kilograms = metrics.filter(({ unit }) => unit === "kg");
  const weights =
    source === "google-health" ? pointsByPrefix(kilograms, WEIGHT_PREFIX) : [];
  const sleep = sleeps.at(-1);
  const heart = hearts.at(-1);
  const steps = stepDays.at(-1);
  const weight = weights.at(-1);
  return [
    sleep && {
      area: "sleep" as const,
      text: formatDuration(sleep.value),
      short: clockLength(sleep.value),
      measure: series.sleep!.label,
      inBed: source === "whoop",
      // Of the length shown itself: a night may have a heart rate and no length,
      // and then the length is another day's. The WHOOP summary leaves naps out.
      night: source === "whoop" || ofNights(series.sleep?.prefix).length > 0,
      days: lastDays(sleeps),
      date: sleep.date,
      source: from,
    },
    heart && {
      area: "heart" as const,
      text: formatMeasure("heartRate", heart.value),
      short: formatMeasureNumber("heartRate", heart.value),
      measure: series.heart!.label,
      days: lastDays(hearts),
      date: heart.date,
      source: from,
    },
    steps && {
      area: "activity" as const,
      text: formatMeasure("steps", steps.value),
      short: formatMeasureCompact("steps", steps.value),
      measure: series.steps!.label,
      days: lastDays(stepDays),
      date: steps.date,
      source: from,
    },
    weight && {
      area: "weight" as const,
      text: formatMeasure("massKg", weight.value),
      short: formatMeasureNumber("massKg", weight.value),
      measure: "Weight",
      days: lastDays(weights),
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
