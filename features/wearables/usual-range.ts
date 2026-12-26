import { roundTo } from "@/infrastructure/format-measure";
import {
  BASELINE_MIN_NIGHTS,
  BASELINE_WINDOW_DAYS,
} from "@/packages/query-tools/replay/baseline";
import { addDays, mad, median } from "@/packages/query-tools/stats";

import type { ChartPoint } from "./interactive-chart";

/**
 * A person's usual range for one daily measure, and the days a small graph of
 * it draws. One place, so a card's number, sentence and band all mean the
 * same "usual": the median of the 28 days before the latest reading, as on
 * Your Twin's cards. Pure.
 *
 * The range is the median plus and minus the median absolute deviation, so at
 * least half of those days lie inside it, and never narrower than `tolerance`
 * either side, so a day or two of steady readings does not make every small
 * change unusual. It describes the person's own days, not a healthy range.
 *
 * Values are rounded to whole numbers, as these measures are shown, so the
 * picture, the words and the comparison cannot differ by a rounding.
 */

/** Days a small graph draws at most, the latest one included. */
export const TREND_DAYS = BASELINE_WINDOW_DAYS;
/** Earlier days with a reading that a usual range needs. */
export const MIN_USUAL_DAYS = BASELINE_MIN_NIGHTS;

export type UsualRange = Readonly<{
  latest: ChartPoint;
  /** Every day from the first one in view to the latest; a day without a reading is null. */
  days: readonly Readonly<{ date: string; value: number | null }>[];
  /** Days with a reading in the 28 before the latest one. */
  earlier: number;
  /** Null with fewer than `MIN_USUAL_DAYS` earlier days. */
  usual: Readonly<{ value: number; low: number; high: number }> | null;
}>;

/** `points` are one per day, oldest first; null when there are none. */
export const usualRange = (
  points: readonly ChartPoint[],
  tolerance: number,
): UsualRange | null => {
  const last = points.at(-1);
  if (!last) return null;
  const latest = { ...last, value: roundTo(last.value, 0) };
  const from = addDays(last.date, -BASELINE_WINDOW_DAYS);
  const before = points
    .filter((p) => p.date >= from && p.date < last.date)
    .map((p) => p.value);

  const start = addDays(last.date, 1 - TREND_DAYS);
  const byDay = new Map(points.map((p) => [p.date, roundTo(p.value, 0)]));
  const days: { date: string; value: number | null }[] = [];
  const first = points.find((p) => p.date >= start)!.date;
  for (let date = first; date <= last.date; date = addDays(date, 1)) {
    days.push({ date, value: byDay.get(date) ?? null });
  }

  const middle = median(before);
  if (middle === null || before.length < MIN_USUAL_DAYS) {
    return { latest, days, earlier: before.length, usual: null };
  }
  const half = Math.max(mad(before) ?? 0, Math.abs(middle) * tolerance);
  return {
    latest,
    days,
    earlier: before.length,
    usual: {
      value: roundTo(middle, 0),
      low: roundTo(Math.max(0, middle - half), 0),
      high: roundTo(middle + half, 0),
    },
  };
};

/**
 * The range as the `usual` and `tolerance` the insight sentences take: its
 * centre and half its width as a share. A latest value inside the band then
 * reads "about your usual", and one outside it above or below.
 */
export const asComparison = (
  range: NonNullable<UsualRange["usual"]>,
): Readonly<{ usual: number; tolerance: number }> => {
  const centre = (range.low + range.high) / 2;
  return {
    usual: centre,
    tolerance: centre === 0 ? 0 : (range.high - range.low) / 2 / centre,
  };
};
