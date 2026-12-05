import { describe, expect, test } from "bun:test";

import {
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
} from "@/packages/query-tools/replay/demo-days";

import { backToTenDaysHref, openDayHref, pickDay } from "./ten-days-links";

describe("links between Your 10-Days and Your Day", () => {
  test("open carries the date and where it came from, nothing about the person", () => {
    expect(openDayHref("2026-10-24")).toBe(
      "/digital-twin/your-day?date=2026-10-24&from=10-days",
    );
  });

  test("back selects the same night again", () => {
    expect(backToTenDaysHref("2026-10-22")).toBe(
      "/digital-twin/your-10-days?day=2026-10-22",
    );
  });

  test("two different dates, and the day with nothing recorded, are kept as asked", () => {
    expect(pickDay("2026-10-20", DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe("2026-10-20");
    expect(pickDay("2026-10-29", DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe("2026-10-29");
    expect(pickDay("2026-10-22", DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe("2026-10-22");
  });

  test("a date outside the range, a malformed one or a repeated key falls back", () => {
    expect(pickDay("2026-10-30", DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe(
      DEMO_REFERENCE_DAY,
    );
    expect(pickDay("27-10-2026", DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe(
      DEMO_REFERENCE_DAY,
    );
    expect(pickDay(["2026-10-20", "2026-10-21"], DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe(
      DEMO_REFERENCE_DAY,
    );
    expect(pickDay(undefined, DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)).toBe(
      DEMO_REFERENCE_DAY,
    );
  });
});
