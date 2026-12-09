import { type WearableSource } from "@/features/wearables/dashboard-headings";
import { SOURCE_SERIES } from "@/features/wearables/kit-cards";
import { pointsByPrefix, type Metric } from "@/features/wearables/metric-utils";
import { type FormattableMetric } from "@/infrastructure/format-measure";
import {
  BASELINE_MIN_NIGHTS,
  BASELINE_WINDOW_DAYS,
} from "@/packages/query-tools/replay/baseline";

/**
 * Your Twin's four kit cards for a measured person (Self or another subject):
 * the latest day of each measure from their own wearables, against the
 * median of the 28 days before it, as the Demo's cards. Sources are tried in
 * a fixed order and the first with the measure wins, so a card never mixes
 * two devices.
 */

export type MeasuredValue = Readonly<{
  value: number | null;
  usual: number | null;
  day: string | null;
}>;

export type MeasuredKit = Readonly<{
  resting: MeasuredValue;
  hrv: MeasuredValue;
  score: MeasuredValue;
  steps: MeasuredValue;
}>;

const ORDER: readonly WearableSource[] = ["oura", "whoop", "google-health"];
const daysBefore = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const NONE: MeasuredValue = { value: null, usual: null, day: null };

const latest = (
  metrics: readonly FormattableMetric[],
  prefixes: readonly string[],
  zeroIsReading = false,
): MeasuredValue => {
  for (const prefix of prefixes) {
    // A heart rate, HRV or score of 0 is a missing night, not a reading.
    const points = pointsByPrefix(metrics as readonly Metric[], prefix).filter(
      (p) => zeroIsReading || p.value > 0,
    );
    const last = points.at(-1);
    if (!last) continue;
    // The card's note says "Usual: 28-day median": the days before, in that window.
    const before = points
      .filter(
        (p) =>
          p.date < last.date && p.date >= daysBefore(last.date, BASELINE_WINDOW_DAYS),
      )
      .map((p) => p.value);
    const usual = before.length < BASELINE_MIN_NIGHTS ? null : median(before);
    return { value: last.value, usual, day: last.date };
  }
  return NONE;
};

const prefixes = (pick: (source: WearableSource) => string | undefined) =>
  ORDER.map(pick).filter((p): p is string => p !== undefined);

const SLEEP_SCORES = new Set(["sleepScore", "sleepPerformance"]);

export const measuredKit = (metrics: readonly FormattableMetric[]): MeasuredKit => ({
  resting: latest(
    metrics,
    prefixes((s) => SOURCE_SERIES[s].heart?.prefix),
  ),
  hrv: latest(
    metrics,
    prefixes((s) => SOURCE_SERIES[s].hrv?.prefix),
  ),
  score: latest(
    metrics,
    prefixes(
      (s) => SOURCE_SERIES[s].scores.find((x) => SLEEP_SCORES.has(x.metric))?.prefix,
    ),
  ),
  steps: latest(
    metrics,
    prefixes((s) => SOURCE_SERIES[s].steps?.prefix),
    true,
  ),
});

export const hasMeasured = (kit: MeasuredKit): boolean =>
  [kit.resting, kit.hrv, kit.score, kit.steps].some((v) => v.value !== null);
