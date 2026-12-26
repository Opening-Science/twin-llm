import { describe, expect, test } from "bun:test";

import { addDays } from "@/packages/query-tools/stats";

import { insight } from "./insight";
import type { ChartPoint } from "./interactive-chart";
import { asComparison, usualRange } from "./usual-range";

const END = "2026-11-07";

/** Synthetic readings, oldest first, ending 7 Nov 2026; null is a day without one. */
const points = (values: readonly (number | null)[]): ChartPoint[] =>
  values.flatMap((value, i) =>
    value === null ? [] : [{ date: addDays(END, i + 1 - values.length), value }],
  );

describe("usualRange", () => {
  test("no reading gives no range", () => {
    expect(usualRange([], 0.05)).toBeNull();
  });

  test("usual is the median of the days before, and the band its median deviation", () => {
    // Before the latest: 50 to 56, median 53, deviations 3 2 1 0 1 2 3, median 2.
    const range = usualRange(points([50, 51, 52, 53, 54, 55, 56, 70]), 0.03)!;
    expect(range.latest).toEqual({ date: END, value: 70 });
    expect(range.earlier).toBe(7);
    expect(range.usual).toEqual({ value: 53, low: 51, high: 55 });
  });

  test("one unusual day does not move the usual, as a mean would", () => {
    const range = usualRange(points([54, 54, 54, 54, 54, 54, 120, 54]), 0.03)!;
    expect(range.usual).toEqual({ value: 54, low: 52, high: 56 });
  });

  test("steady readings keep a band as wide as the tolerance", () => {
    const range = usualRange(points(Array(8).fill(8_000)), 0.05)!;
    expect(range.usual).toEqual({ value: 8_000, low: 7_600, high: 8_400 });
  });

  test("six earlier days are too few: the days are there, the range is not", () => {
    const range = usualRange(points([54, 55, 56, 54, 55, 56, 57]), 0.03)!;
    expect(range.earlier).toBe(6);
    expect(range.usual).toBeNull();
    expect(range.days).toHaveLength(7);
  });

  test("a missing day is a null in its place, and does not count", () => {
    const range = usualRange(points([54, null, 56, 57]), 0.03)!;
    expect(range.days.map((d) => d.value)).toEqual([54, null, 56, 57]);
    expect(range.days.map((d) => d.date)).toEqual([
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
    ]);
    expect(range.earlier).toBe(2);
  });

  test("draws 28 days at most and starts at the first reading in view", () => {
    const long = usualRange(points(Array(40).fill(60)), 0.05)!;
    expect(long.days).toHaveLength(28);
    expect(long.days[0]!.date).toBe("2026-10-11");
    expect(long.earlier).toBe(28);
    // The first of the 28 days has no reading: the line starts at the first one that does.
    const late = usualRange(points([60, ...Array(20).fill(null), 60, 61]), 0.05)!;
    expect(late.days).toHaveLength(23);
  });

  test("a reading older than the window is neither drawn nor counted", () => {
    const range = usualRange(points([99, ...Array(30).fill(null), 60]), 0.05)!;
    expect(range.days).toEqual([{ date: END, value: 60 }]);
    expect(range.earlier).toBe(0);
  });
});

describe("asComparison", () => {
  const before = [50, 51, 52, 53, 54, 55, 56];
  const said = (latest: number) => {
    const range = usualRange(points([...before, latest]), 0.03)!;
    return insight("restingHeartRate", {
      template: "today",
      today: range.latest.value,
      ...asComparison(range.usual!),
    });
  };

  test("the sentence turns exactly at the band's edges, 51 and 55", () => {
    expect(said(50)).toContain("below your usual");
    expect(said(51)).toContain("about your usual");
    expect(said(55)).toContain("about your usual");
    expect(said(56)).toContain("above your usual");
    // 55.4 is shown as 55, so it reads as 55.
    expect(said(55.4)).toContain("about your usual");
  });

  test("a usual of zero does not divide by zero", () => {
    expect(asComparison({ value: 0, low: 0, high: 0 })).toEqual({
      usual: 0,
      tolerance: 0,
    });
  });
});
