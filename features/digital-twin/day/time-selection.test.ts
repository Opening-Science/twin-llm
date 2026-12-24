import { describe, expect, test } from "bun:test";

import {
  dayCount,
  legacyTenDaysHref,
  MAX_RANGE_DAYS,
  parseTimeSelection,
  matchingPreset,
  presetRange,
  RANGE_PRESETS,
  rangeOf,
  selectionDays,
  selectionHref,
  shiftDay,
} from "./time-selection";
import { YOUR_DAY_COPY } from "../twin-page-copy";

const FALLBACK = "2026-10-27";
const ANCHOR = "2026-10-29";
const parse = (query: Parameters<typeof parseTimeSelection>[0]) =>
  parseTimeSelection(query, FALLBACK, ANCHOR);

describe("parseTimeSelection", () => {
  test("no query is the fallback day", () => {
    expect(parse({})).toEqual({
      selection: { mode: "day", day: FALLBACK },
      problem: null,
    });
  });

  test("a date is that day", () => {
    expect(parse({ date: "2026-11-25" }).selection).toEqual({
      mode: "day",
      day: "2026-11-25",
    });
  });

  test("start and end make a range, either way round", () => {
    const range = { mode: "range", start: "2026-10-02", end: "2026-10-09" } as const;
    expect(parse({ start: "2026-10-02", end: "2026-10-09" }).selection).toEqual(range);
    expect(parse({ start: "2026-10-09", end: "2026-10-02" }).selection).toEqual(range);
  });

  test("the same start and end is one day", () => {
    expect(parse({ start: "2026-10-02", end: "2026-10-02" }).selection).toEqual({
      mode: "day",
      day: "2026-10-02",
    });
  });

  test(`a range takes ${MAX_RANGE_DAYS} days and no more`, () => {
    const year = parse({ start: "2025-10-30", end: "2026-10-29" });
    expect(year.problem).toBeNull();
    expect(selectionDays(year.selection)).toHaveLength(MAX_RANGE_DAYS);
    expect(parse({ start: "2025-10-29", end: "2026-10-29" })).toEqual({
      selection: { mode: "day", day: FALLBACK },
      problem: "too-long",
    });
  });

  test("a preset ends on the anchor", () => {
    expect(parse({ range: "10" }).selection).toEqual({
      mode: "range",
      start: "2026-10-20",
      end: ANCHOR,
    });
  });

  test("anything malformed or repeated falls back to one day, with the reason", () => {
    for (const query of [
      { date: "27-10-2026" },
      { date: "2026-02-31" },
      { date: ["2026-10-20", "2026-10-21"] },
      { start: "2026-10-02" },
      { end: "2026-10-02" },
      { start: "2026-13-40", end: "2026-10-04" },
      { start: ["2026-10-02"], end: "2026-10-04" },
      { range: "99" },
    ]) {
      expect(parse(query)).toEqual({
        selection: { mode: "day", day: FALLBACK },
        problem: "invalid",
      });
    }
  });

  test("a bad range with a good date keeps the date", () => {
    expect(parse({ start: "2026-10-02", date: "2026-10-05" }).selection).toEqual({
      mode: "day",
      day: "2026-10-05",
    });
  });
});

describe("calendar arithmetic", () => {
  test("the clock-change day is one day, and months and years join up", () => {
    expect(dayCount("2026-10-24", "2026-10-26")).toBe(3);
    expect(dayCount("2026-03-28", "2026-03-30")).toBe(3);
    expect(shiftDay("2026-10-01", -2)).toBe("2026-09-29");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(
      selectionDays({ mode: "range", start: "2026-10-24", end: "2026-10-26" }),
    ).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
  });

  test("a preset counts back from its end", () => {
    expect(presetRange("2026-10-29", 7)).toEqual({
      mode: "range",
      start: "2026-10-23",
      end: "2026-10-29",
    });
    expect(selectionDays(presetRange("2026-10-29", 365))).toHaveLength(365);
  });

  test("rangeOf refuses past the cap", () => {
    expect(rangeOf("2026-01-01", "2027-01-01")).toBe("too-long");
    expect(rangeOf("2026-01-01", "2026-12-31")).not.toBe("too-long");
  });
});

describe("links", () => {
  test("only calendar dates travel", () => {
    expect(selectionHref({ mode: "day", day: "2026-10-24" })).toBe(
      "/digital-twin/your-day?date=2026-10-24",
    );
    expect(selectionHref(presetRange("2026-10-29", 3))).toBe(
      "/digital-twin/your-day?start=2026-10-27&end=2026-10-29",
    );
  });

  test("old Your 10-Days links keep their nights", () => {
    expect(legacyTenDaysHref({})).toBe("/digital-twin/your-day?range=10");
    expect(legacyTenDaysHref({ range: "7" })).toBe("/digital-twin/your-day?range=7");
    expect(legacyTenDaysHref({ range: "30" })).toBe("/digital-twin/your-day?range=30");
    expect(
      legacyTenDaysHref({ range: "custom", from: "2026-10-09", to: "2026-10-02" }),
    ).toBe("/digital-twin/your-day?start=2026-10-02&end=2026-10-09");
    expect(legacyTenDaysHref({ range: "custom", from: "2026-10-09" })).toBe(
      "/digital-twin/your-day?range=10",
    );
    expect(legacyTenDaysHref({ range: "7", day: "2026-10-25" })).toBe(
      "/digital-twin/your-day?date=2026-10-25",
    );
    expect(legacyTenDaysHref({ range: "7", day: "2026-13-40" })).toBe(
      "/digital-twin/your-day?range=7",
    );
  });
});

describe("the quick ranges (#1053)", () => {
  test("a week, a month, 3 and 6 months and a year, each within the longest range", () => {
    expect(RANGE_PRESETS.map(YOUR_DAY_COPY.picker.lastDays)).toEqual([
      "Last 7 days",
      "Last 30 days",
      "Last 3 months",
      "Last 6 months",
      "Last year",
    ]);
    expect(RANGE_PRESETS.every((count) => count <= MAX_RANGE_DAYS)).toBe(true);
  });

  test("a range that is a quick range is that one; others are none", () => {
    expect(matchingPreset(presetRange("2026-10-29", 30))).toBe(30);
    expect(matchingPreset(presetRange("2026-10-29", 365))).toBe(365);
    expect(matchingPreset(presetRange("2026-10-29", 10))).toBeNull();
    expect(matchingPreset({ mode: "day", day: "2026-10-29" })).toBeNull();
    expect(matchingPreset(null)).toBeNull();
  });
});
