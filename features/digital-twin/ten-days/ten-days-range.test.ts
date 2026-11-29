import { describe, expect, test } from "bun:test";

import {
  MAX_NIGHTS,
  nightsTitle,
  parseRange,
  rangeDays,
  rangeHref,
} from "./ten-days-range";

const SPAN = { first: "2026-09-29", last: "2026-10-29" } as const;
const TEN = rangeDays("2026-10-29", 10);

describe("rangeDays", () => {
  test("counts back from the end, oldest first", () => {
    expect(rangeDays("2026-10-29", 3)).toEqual([
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
    ]);
  });

  test("the clock-change night is one night, and months join up", () => {
    expect(rangeDays("2026-10-26", 3)).toEqual([
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
    ]);
    expect(rangeDays("2026-10-01", 3)).toEqual([
      "2026-09-29",
      "2026-09-30",
      "2026-10-01",
    ]);
  });

  test("no nights for a count of zero", () => {
    expect(rangeDays("2026-10-29", 0)).toEqual([]);
  });
});

describe("parseRange", () => {
  test("no range is the default ten, ending on the last night", () => {
    expect(parseRange({}, SPAN)).toEqual({ choice: "10", days: TEN });
    expect(parseRange({ range: "10" }, SPAN)).toEqual({ choice: "10", days: TEN });
  });

  test("week and month end on the last night", () => {
    const week = parseRange({ range: "7" }, SPAN);
    expect(week.choice).toBe("7");
    expect(week.days).toEqual(rangeDays("2026-10-29", 7));
    const month = parseRange({ range: "30" }, SPAN);
    expect(month.days).toHaveLength(30);
    expect(month.days[0]).toBe("2026-09-30");
    expect(month.days.at(-1)).toBe("2026-10-29");
  });

  test("custom keeps both dates, and swaps them when reversed", () => {
    const days = ["2026-10-02", "2026-10-03", "2026-10-04"];
    expect(
      parseRange({ range: "custom", from: "2026-10-02", to: "2026-10-04" }, SPAN),
    ).toEqual({ choice: "custom", days });
    expect(
      parseRange({ range: "custom", from: "2026-10-04", to: "2026-10-02" }, SPAN),
    ).toEqual({ choice: "custom", days });
  });

  test("custom alone opens the form on the default ten", () => {
    expect(parseRange({ range: "custom" }, SPAN)).toEqual({
      choice: "custom",
      days: TEN,
    });
  });

  test(`custom takes up to ${MAX_NIGHTS} nights and no more`, () => {
    expect(
      parseRange({ range: "custom", from: "2026-09-29", to: "2026-10-29" }, SPAN).days,
    ).toHaveLength(MAX_NIGHTS);
    expect(
      parseRange(
        { range: "custom", from: "2026-09-28", to: "2026-10-29" },
        { first: "2026-09-01", last: "2026-10-29" },
      ),
    ).toEqual({ choice: "10", days: TEN });
  });

  test("anything else falls back to the default ten", () => {
    const fallback = { choice: "10", days: TEN } as const;
    for (const query of [
      { range: "99" },
      { range: ["7", "30"] },
      { range: "custom", from: "2026-10-02" },
      { range: "custom", from: "2026-13-40", to: "2026-10-04" },
      { range: "custom", from: "2026-02-31", to: "2026-10-04" },
      { range: "custom", from: "2026-09-01", to: "2026-10-04" },
      { range: "custom", from: "2026-10-02", to: "2026-11-30" },
      { range: "custom", from: ["2026-10-02"], to: "2026-10-04" },
    ]) {
      expect(parseRange(query, SPAN)).toEqual(fallback);
    }
  });
});

describe("rangeHref", () => {
  test("the default ten has no parameter", () => {
    expect(rangeHref("/x", "10")).toBe("/x");
    expect(rangeHref("/x", "7")).toBe("/x?range=7");
    expect(rangeHref("/x", "custom")).toBe("/x?range=custom");
  });
});

describe("nightsTitle", () => {
  test("words up to ten, figures after", () => {
    expect(nightsTitle(1)).toBe("One night");
    expect(nightsTitle(7)).toBe("Seven nights");
    expect(nightsTitle(10)).toBe("Ten nights");
    expect(nightsTitle(30)).toBe("30 nights");
  });
});
