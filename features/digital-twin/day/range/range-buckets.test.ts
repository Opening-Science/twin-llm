import { describe, expect, test } from "bun:test";

import { presetRange, selectionDays } from "../time-selection";
import { bucketOf, bucketValues, rangeBuckets } from "./range-buckets";

describe("rangeBuckets", () => {
  test("up to two months, a bar a day", () => {
    const days = selectionDays(presetRange("2026-10-29", 62));
    const buckets = rangeBuckets(days);
    expect(buckets).toHaveLength(62);
    expect(buckets[5]).toEqual({ first: days[5], last: days[5], indexes: [5] });
  });

  test("a year, a bar a week, the last one short", () => {
    const days = selectionDays(presetRange("2026-10-29", 365));
    const buckets = rangeBuckets(days);
    expect(buckets).toHaveLength(53);
    expect(buckets[0]?.indexes).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(buckets.at(-1)?.indexes).toEqual([364]);
    expect(buckets.at(-1)?.last).toBe("2026-10-29");
    expect(bucketOf(buckets, 364)).toBe(52);
    expect(bucketOf(buckets, 8)).toBe(1);
  });

  test("a bucket averages or adds its days, and is empty only when all are", () => {
    const buckets = rangeBuckets(["a", "b", "c", "d", "e", "f", "g", "h"], 2);
    const values = [1, null, 3, null, null, null, null, null];
    expect(bucketValues(values, buckets, "mean")).toEqual([2, null]);
    expect(bucketValues(values, buckets, "sum")).toEqual([4, null]);
  });
});
