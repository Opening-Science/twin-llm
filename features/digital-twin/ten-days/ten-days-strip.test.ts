import { describe, expect, test } from "bun:test";

import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoPerson,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { nightSummaries } from "@/packages/query-tools/replay/nights";

import { dayStrip } from "./ten-days-strip";

const HISTORY = demoReplayDays(DEMO_PERSON_A);
const NIGHTS = nightSummaries(
  HISTORY,
  { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE, origin: "synthetic_demo" },
  DEMO_TEN_DAYS,
);
const PERSON = demoPerson(DEMO_PERSON_A);
const stripAt = (index: number) => {
  const night = NIGHTS[index]!;
  return dayStrip(HISTORY.find((day) => day.day === night.day) ?? null, night, PERSON);
};

describe("dayStrip", () => {
  test("a full day: one run of readings, the night, its low and the zone minutes", () => {
    const strip = stripAt(7);
    expect(strip.day).toBe("2026-10-27");
    expect(strip.length).toBe(1440);
    expect(strip.segments.map((run) => run.length)).toEqual([138]);
    expect(strip.night).toEqual({ from: 0, to: 390 });
    expect(strip.low).toEqual({ min: 225, value: 58 });
    expect(strip.high).toEqual({ min: 1111, value: 172 });
    expect(strip.zones).toEqual({
      state: "available",
      minutes: { light: 109, moderate: 6, intense: 49, very_intense: 0 },
      rule: "Minutes of heart rate at 57–63, 64–76, 77–95 and 96% or more of the age-estimated maximum (ACSM, Garber et al. 2011); maximum 208 − 0.7 × age (Tanaka 2001).",
      maxText: "Estimated maximum 184 bpm from age 34, not measured.",
    });
  });

  test("the clock change day is 25 hours and its marks sit at local time", () => {
    const strip = stripAt(5);
    expect(strip.day).toBe("2026-10-25");
    expect(strip.length).toBe(1500);
    expect(strip.ticks).toEqual([
      { min: 0, label: "00:00" },
      { min: 420, label: "06:00" },
      { min: 780, label: "12:00" },
      { min: 1140, label: "18:00" },
      { min: 1500, label: "24:00" },
    ]);
  });

  test("a day with nothing recorded has no line, no night and no zones", () => {
    const strip = stripAt(2);
    expect(strip.day).toBe("2026-10-22");
    expect(strip.segments).toEqual([]);
    expect(strip.night).toBeNull();
    expect(strip.low).toBeNull();
    expect(strip.high).toBeNull();
    expect(strip.zones).toEqual({
      state: "unavailable",
      text: "No heart rate recorded on this day.",
    });
  });

  test("without a person record there are no zones, not a guessed age", () => {
    const night = NIGHTS[7]!;
    const strip = dayStrip(
      HISTORY.find((day) => day.day === night.day) ?? null,
      night,
      null,
    );
    expect(strip.zones).toEqual({
      state: "unavailable",
      text: "No age on record, so no zones.",
    });
  });
});
