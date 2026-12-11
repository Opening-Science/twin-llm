/**
 * Long ranges on a bar chart (#866 follow-up): up to two months show one bar
 * a day; longer stretches show one bar a week, so a year stays readable. A
 * bucket keeps which days it holds, so the focused day still finds its bar.
 */

export const DAILY_BAR_LIMIT = 62;
const WEEK = 7;

export type Bucket = Readonly<{
  first: string;
  last: string;
  /** Positions of the bucket's days in the range. */
  indexes: readonly number[];
}>;

export const rangeBuckets = (
  days: readonly string[],
  limit: number = DAILY_BAR_LIMIT,
): readonly Bucket[] => {
  const size = days.length <= limit ? 1 : WEEK;
  const buckets: Bucket[] = [];
  for (let from = 0; from < days.length; from += size) {
    const indexes = Array.from(
      { length: Math.min(size, days.length - from) },
      (_, offset) => from + offset,
    );
    buckets.push({
      first: days[from]!,
      last: days[indexes.at(-1)!]!,
      indexes,
    });
  }
  return buckets;
};

/** A bucket's value: the days' mean or sum, or null when none of them has one. */
export const bucketValues = (
  values: readonly (number | null)[],
  buckets: readonly Bucket[],
  how: "mean" | "sum",
): readonly (number | null)[] =>
  buckets.map(({ indexes }) => {
    const present = indexes
      .map((index) => values[index] ?? null)
      .filter((value): value is number => value !== null);
    if (present.length === 0) return null;
    const total = present.reduce((sum, value) => sum + value, 0);
    return how === "sum" ? total : total / present.length;
  });

/** The bucket holding the day at `index`, or -1. */
export const bucketOf = (buckets: readonly Bucket[], index: number): number =>
  buckets.findIndex(({ indexes }) => indexes.includes(index));
