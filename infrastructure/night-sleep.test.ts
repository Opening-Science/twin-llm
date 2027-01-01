import { describe, expect, test } from "bun:test";

import { isNightSleep, isOuraNight } from "./night-sleep";

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe("isNightSleep", () => {
  test.each([
    ["a nap after lunch", 90, at(14), false],
    ["a long sleep by day, after a night shift", 180, at(9, 30), true],
    ["just under three hours by day", 179, at(9), false],
    ["a short night", 120, at(2), true],
    ["the last minute before the day", 60, at(8, 59), true],
    ["the last minute of the day", 60, at(19, 59), false],
    ["the evening", 60, at(20), true],
    ["short, and no start time", 60, null, false],
    ["long, and no start time", 400, null, true],
    ["no length, by night", null, at(23), true],
    ["nothing known", null, null, false],
  ])("%s", (_, minutes, startsAt, expected) => {
    expect(isNightSleep({ minutes, startsAt })).toBe(expected);
  });
});

describe("isOuraNight", () => {
  const sleep = (type: string | null, start: string, minutes: number) => ({
    type,
    bedtime_start: `2027-01-01T${start}`,
    total_sleep_duration: minutes * 60,
  });

  test("Oura's own type goes first", () => {
    expect(isOuraNight(sleep("long_sleep", "13:00:00+01:00", 170))).toBe(true);
    for (const type of ["late_nap", "rest", "deleted"]) {
      expect(isOuraNight(sleep(type, "23:00:00+01:00", 400))).toBe(false);
    }
  });

  test("a sleep without that type is judged by its length and local start", () => {
    expect(isOuraNight(sleep("sleep", "14:00:00+01:00", 40))).toBe(false);
    expect(isOuraNight(sleep("sleep", "14:00:00+01:00", 310))).toBe(true);
    // 23:30 in New York, although it is 4:30 the next morning in UTC.
    expect(isOuraNight(sleep(null, "23:30:00.000-05:00", 100))).toBe(true);
    // 14:00 in Tokyo is 5:00 in UTC, and still an afternoon nap.
    expect(isOuraNight(sleep(null, "14:00:00+09:00", 100))).toBe(false);
  });
});
