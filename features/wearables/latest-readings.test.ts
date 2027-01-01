import { describe, expect, test } from "bun:test";

import { buildOuraSummary } from "@/features/oura/summary";
import { buildWhoopSummary } from "@/features/whoop/summary";

import { newestLinkedReadings, latestReadings } from "./latest-readings";
import type { Summary } from "./metric-utils";

/** Synthetic values only. */
const summary = (metrics: readonly Record<string, unknown>[]): Summary =>
  ({
    window: { startDate: "2026-12-25", endDate: "2027-01-01" },
    metrics: metrics.map((metric) => ({ label: "", ...metric })),
  }) as unknown as Summary;

const night = (date: string, value: number, period = "long_sleep") => ({
  key: `sleep.duration.${period}.${date}`,
  value,
  date,
  unit: "min",
});

const NOTHING = { oura: null, whoop: null, "google-health": null };

describe("the newest reading of each kind", () => {
  test("takes the newest night, and the night rather than a nap", () => {
    const [sleep] = latestReadings(
      "oura",
      summary([
        night("2027-01-01", 444),
        night("2027-01-01", 20, "late_nap"),
        night("2026-12-31", 400),
      ]),
    );
    expect(sleep).toMatchObject({
      area: "sleep",
      text: "7 hr 24 min",
      short: "7:24",
      date: "2027-01-01",
      source: "Oura",
    });
  });

  test("a kind with no reading is left out, never filled in", () => {
    const shown = latestReadings(
      "oura",
      summary([{ key: "activity.steps.2026-12-31", value: 8412, date: "2026-12-31" }]),
    );
    expect(shown.map(({ area, text }) => [area, text])).toEqual([["activity", "8,412"]]);
    expect(latestReadings("oura", summary([]))).toEqual([]);
  });

  test("a weight that is not in kilograms is not shown as kilograms", () => {
    const weight = (unit: string) =>
      latestReadings(
        "google-health",
        summary([
          { key: "google.weight.2026-12-30", value: 68.1, date: "2026-12-30", unit },
        ]),
      );
    expect(weight("kg")).toMatchObject([{ area: "weight", text: "68.1 kg" }]);
    expect(weight("lb")).toEqual([]);
  });

  test("a wearable that is not linked is never read", () => {
    const summaries = { ...NOTHING, oura: summary([night("2027-01-01", 444)]) };
    const linked = { oura: false, whoop: true, "google-health": false };
    expect(newestLinkedReadings(linked, summaries)).toEqual([]);
    expect(newestLinkedReadings({ ...linked, oura: true }, summaries)).toHaveLength(1);
  });

  test("each kind takes the newest reading, whichever linked wearable has it", () => {
    const hr = (key: string, value: number, date: string) => ({
      key: `${key}.${date}`,
      value,
      date,
      unit: "bpm",
    });
    const shown = newestLinkedReadings(
      { oura: true, whoop: true, "google-health": true },
      {
        oura: summary([
          night("2026-12-20", 444),
          hr("sleep.hr.long_sleep", 52, "2026-12-20"),
        ]),
        whoop: summary([
          hr("whoop.recovery.rhr", 55, "2027-01-01"),
          { key: "whoop.sleep.in_bed_min.2026-12-20", value: 500, date: "2026-12-20" },
        ]),
        "google-health": summary([
          hr("google.daily-resting-heart-rate", 58, "2027-01-01"),
        ]),
      },
    );
    expect(shown.map(({ area, short, source }) => [area, short, source])).toEqual([
      ["sleep", "7:24", "Oura"],
      ["heart", "55", "WHOOP"],
    ]);
  });

  test("WHOOP's night is time in bed, and says so", () => {
    const bed = {
      key: "whoop.sleep.in_bed_min.2027-01-01",
      value: 480,
      date: "2027-01-01",
    };
    expect(latestReadings("whoop", summary([bed]))).toMatchObject([
      { area: "sleep", short: "8:00", inBed: true },
    ]);
    expect(latestReadings("oura", summary([night("2027-01-01", 444)]))).toMatchObject([
      { inBed: false },
    ]);
  });

  test("a day with only a nap never takes the place of the night before", () => {
    const period = (day: string, type: string, minutes: number | null) => ({
      id: `synthetic-${day}-${type}`,
      day,
      type,
      bedtime_start: `${day}T00:00:00+00:00`,
      bedtime_end: `${day}T08:00:00+00:00`,
      total_sleep_duration: minutes === null ? null : minutes * 60,
      average_heart_rate: type === "long_sleep" ? 54 : 70,
    });
    const read = (periods: readonly ReturnType<typeof period>[]) =>
      latestReadings(
        "oura",
        buildOuraSummary(
          [{ type: "sleep", data: { data: periods, next_token: null } }] as never,
          { startDate: "2026-12-25", endDate: "2027-01-01" },
        ),
      );
    const both = read([
      period("2026-12-31", "long_sleep", 444),
      period("2027-01-01", "late_nap", 20),
    ]);
    expect(both).toMatchObject([
      { area: "sleep", short: "7:24", date: "2026-12-31", night: true },
      { area: "heart", short: "54", date: "2026-12-31" },
    ]);
    // A night with a heart rate but no length does not make the next day's nap a night.
    const noLength = read([
      period("2026-12-31", "long_sleep", null),
      period("2027-01-01", "late_nap", 20),
    ]);
    expect(noLength).toMatchObject([
      { area: "sleep", short: "0:20", date: "2027-01-01", night: false },
      { area: "heart", short: "54", date: "2026-12-31" },
    ]);
    // Only a nap: shown as sleep, never as a night.
    expect(read([period("2027-01-01", "late_nap", 20)])[0]).toMatchObject({
      short: "0:20",
      night: false,
    });
  });

  test("a tile's line holds the two weeks up to the reading, gaps kept", () => {
    const [sleep] = latestReadings(
      "oura",
      summary([
        night("2026-12-01", 300),
        night("2026-12-19", 420),
        night("2026-12-30", 400),
        night("2027-01-01", 444),
      ]),
    );
    expect(sleep!.days).toEqual([420, ...Array(10).fill(null), 400, null, 444]);
  });

  test("a nap leaves a gap in the line", () => {
    const asNight = { night: true };
    const [sleep] = latestReadings(
      "oura",
      summary([
        { ...night("2026-12-30", 400), ...asNight },
        night("2026-12-31", 20),
        { ...night("2027-01-01", 444), ...asNight },
      ]),
    );
    expect(sleep!.days.slice(-3)).toEqual([400, null, 444]);
  });

  test("a WHOOP row without a date never stands in for the newest day", () => {
    const sleep = (end: string | null, hours: number) => ({
      end,
      nap: false,
      score: { stage_summary: { total_in_bed_time_milli: hours * 3_600_000 } },
    });
    const recovery = (created_at: string | null, resting_heart_rate: number) => ({
      created_at,
      score: { resting_heart_rate },
    });
    const built = buildWhoopSummary(
      {
        recovery: [recovery("2026-12-31T07:00:00Z", 52), recovery(null, 99)],
        cycles: [],
        sleep: [sleep("2026-12-31T06:30:00Z", 8), sleep(null, 3)],
        workouts: [],
      } as never,
      { startDate: "2026-12-25", endDate: "2027-01-01" },
    );
    // The undated heart rate is really there; the summary itself drops a sleep
    // without an end.
    expect(built.metrics.filter(({ date }) => date === "unknown")).toHaveLength(1);
    const readings = latestReadings("whoop", built);
    expect(readings).toMatchObject([
      { area: "sleep", short: "8:00", date: "2026-12-31" },
      { area: "heart", short: "52", date: "2026-12-31" },
    ]);
    expect(readings[1]!.days.filter((value) => value !== null)).toEqual([52]);
  });
});
