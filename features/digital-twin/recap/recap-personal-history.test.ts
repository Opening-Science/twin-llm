import { describe, expect, test } from "bun:test";

import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";
import { buildWhoopFhirBundle } from "@/infrastructure/open-twin-adapters/whoop";

import { RECAP_COPY } from "./recap-copy";
import { recapDemoDays, type RecapDay } from "./recap-demo";
import { buildRecap } from "./recap-model";
import { type PersonalRecapDay } from "./recap-personal";
import {
  ouraSleepPeriods,
  personalHistory,
  recapDates,
  recapDevices,
  whoopSleepPeriods,
  whoopWorkouts,
} from "./recap-personal-history";

/** Made-up rows only: no real wearer, device record or date of theirs. */
const empty = (date: string): RecapDay => ({
  date,
  sleepMinutes: null,
  bedtime: null,
  wake: null,
  restingHr: null,
  hrvMs: null,
  steps: null,
  activeMinutes: null,
  glucoseInRange: null,
  walkKm: null,
  walkMinutes: null,
});

const NONE = {
  sleep: null,
  rhythm: null,
  heart: null,
  hrv: null,
  activity: null,
} as const;

const row = (
  date: string,
  day: Partial<RecapDay> = {},
  sources: Partial<PersonalRecapDay["sources"]> = {},
): PersonalRecapDay => ({
  day: { ...empty(date), ...day },
  sources: { ...NONE, ...sources },
  workouts: [],
});

describe("recapDates", () => {
  test("ends on today, oldest first, across a month end", () => {
    expect(recapDates("2026-03-02", 4)).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
      "2026-03-02",
    ]);
  });

  test("reads 400 days by default, enough for six months and the stretch before", () => {
    const dates = recapDates("2026-12-01");
    expect(dates).toHaveLength(400);
    expect(dates.at(-1)).toBe("2026-12-01");
  });
});

describe("personalHistory", () => {
  test("ends on the last day with a reading, so a device that stopped syncing still shows", () => {
    const rows = [
      row("2026-01-01"),
      row("2026-01-02", { steps: 4000 }, { activity: "WHOOP" }),
      row("2026-01-03"),
      row("2026-01-04", { restingHr: 58 }, { heart: "WHOOP" }),
      row("2026-01-05"),
      row("2026-01-06"),
    ];
    expect(personalHistory(rows).map((day) => day.date)).toEqual([
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-04",
    ]);
  });

  test("keeps gaps as gaps, never filled in", () => {
    const rows = [
      row("2026-01-01", { steps: 100 }),
      row("2026-01-02"),
      row("2026-01-03", { steps: 200 }),
    ];
    expect(personalHistory(rows)[1]).toEqual(empty("2026-01-02"));
  });

  test("no readings at all gives no history", () => {
    expect(personalHistory([row("2026-01-01"), row("2026-01-02")])).toEqual([]);
  });
});

describe("recapDevices", () => {
  test("lists the devices used, in the adapter's order, once each", () => {
    const rows = [
      row("2026-01-01", {}, { activity: "WHOOP", heart: "WHOOP" }),
      row("2026-01-02", {}, { sleep: "Oura", hrv: "Oura" }),
    ];
    expect(recapDevices(rows)).toEqual(["Oura", "WHOOP"]);
  });

  test("nothing used gives nothing", () => {
    expect(recapDevices([row("2026-01-01")])).toEqual([]);
  });
});

describe("buildRecap source", () => {
  const receiptSources = (recap: ReturnType<typeof buildRecap>) =>
    recap.cards.flatMap((card) => (card.receipt ? [card.receipt.source] : []));

  test("the demo keeps the synthetic ring by default", () => {
    const sources = receiptSources(buildRecap(recapDemoDays(), "30d"));
    expect(sources.length).toBeGreaterThan(0);
    expect(
      sources.some((source) => source.includes(RECAP_COPY.receipt.source.ring)),
    ).toBe(true);
  });

  test("a person's own Recap names their devices instead", () => {
    const recap = buildRecap(
      recapDemoDays(),
      "30d",
      undefined,
      undefined,
      "Oura · WHOOP",
    );
    const sources = receiptSources(recap);
    expect(sources.some((source) => source.includes("Oura · WHOOP"))).toBe(true);
    expect(
      sources.some((source) => source.includes(RECAP_COPY.receipt.source.ring)),
    ).toBe(false);
  });
});

describe("ouraSleepPeriods", () => {
  const bundle = buildOuraFhirBundle(
    [
      {
        type: "sleep",
        data: {
          next_token: null,
          data: [
            {
              id: "sleep-synthetic-night",
              day: "2026-11-02",
              type: "long_sleep",
              bedtime_start: "2026-11-01T23:40:00+01:00",
              bedtime_end: "2026-11-02T07:10:00+01:00",
              total_sleep_duration: 26_460,
              average_hrv: 48,
              lowest_heart_rate: 51,
            },
          ],
        },
      },
    ],
    { types: ["sleep"], start_date: "2026-11-02", end_date: "2026-11-02" },
    { subjectKey: "synthetic-subject-a", timestamp: "2026-11-03T00:00:00Z" },
  );

  test("reads a night from a bundle built the way a sync builds it, on the day it ends", () => {
    const periods = ouraSleepPeriods(bundle, "Europe/Berlin");
    expect(periods).toHaveLength(1);
    expect(periods[0]?.device).toBe("Oura");
    expect(periods[0]?.day).toBe("2026-11-02");
    expect(Date.parse(periods[0]!.end) - Date.parse(periods[0]!.start)).toBe(
      7.5 * 60 * 60_000,
    );
  });

  test("marks what Oura calls a nap or a rest, and nothing else", () => {
    const typed = (type: "late_nap" | "rest" | "sleep") =>
      buildOuraFhirBundle(
        [
          {
            type: "sleep",
            data: {
              next_token: null,
              data: [
                {
                  id: "sleep-synthetic-short",
                  day: "2026-11-02",
                  type,
                  bedtime_start: "2026-11-02T14:00:00+01:00",
                  bedtime_end: "2026-11-02T14:40:00+01:00",
                  total_sleep_duration: 2_100,
                },
              ],
            },
          },
        ],
        { types: ["sleep"], start_date: "2026-11-02", end_date: "2026-11-02" },
        { subjectKey: "synthetic-subject-a", timestamp: "2026-11-03T00:00:00Z" },
      );
    const marks = (["late_nap", "rest", "sleep"] as const).map((type) =>
      ouraSleepPeriods(typed(type), "Europe/Berlin").map(({ nap }) => nap === true),
    );
    expect(marks).toEqual([[true], [true], [false]]);
  });

  test("no bundle gives no periods", () => {
    expect(ouraSleepPeriods(null, "Europe/Berlin")).toEqual([]);
  });
});

describe("whoopSleepPeriods", () => {
  /** A made-up WHOOP night and nap, built the way a sync builds them. */
  const bundle = buildWhoopFhirBundle(
    {
      recovery: [],
      cycles: [],
      sleep: [
        {
          id: "sleep-synthetic-night",
          start: "2026-11-01T22:40:00.000Z",
          end: "2026-11-02T06:10:00.000Z",
          nap: false,
        },
        {
          id: "sleep-synthetic-nap",
          start: "2026-11-02T13:00:00.000Z",
          end: "2026-11-02T13:40:00.000Z",
          nap: true,
        },
      ],
      workouts: [],
    },
    { subjectKey: "synthetic-subject-a", timestamp: "2026-11-03T00:00:00Z" },
  );

  test("reads the main sleep on the local day it ends, and never a nap", () => {
    expect(whoopSleepPeriods(bundle, "Europe/Berlin")).toEqual([
      {
        device: "WHOOP",
        day: "2026-11-02",
        start: "2026-11-01T22:40:00.000Z",
        end: "2026-11-02T06:10:00.000Z",
      },
    ]);
  });

  test("an Oura bundle gives no WHOOP periods, and no bundle none", () => {
    expect(whoopSleepPeriods(null, "Europe/Berlin")).toEqual([]);
    expect(ouraSleepPeriods(bundle, "Europe/Berlin")).toEqual([]);
  });
});

describe("whoopWorkouts", () => {
  /** Made-up WHOOP workouts, built the way a sync builds them. */
  const workout = (
    id: string,
    start: string,
    end: string,
    sport_name?: string,
    distance_meter?: number | null,
  ) => ({
    id,
    start,
    end,
    sport_name,
    score_state: "SCORED",
    score: { strain: 10, average_heart_rate: 140, kilojoule: 1_500, distance_meter },
  });
  const bundle = buildWhoopFhirBundle(
    {
      recovery: [],
      cycles: [],
      sleep: [],
      workouts: [
        workout(
          "workout-evening",
          "2026-11-02T17:00:00.000Z",
          "2026-11-02T17:45:30.000Z",
          "Running",
          8_250,
        ),
        // 23:30 UTC is 00:30 the next day in Berlin, so it counts for that day.
        // No GPS, so no distance; no sport name, so the sync calls it "workout".
        workout(
          "workout-late",
          "2026-11-02T23:30:00.000Z",
          "2026-11-03T00:00:00.000Z",
          undefined,
          null,
        ),
      ],
    },
    { subjectKey: "synthetic-subject-a", timestamp: "2026-11-04T00:00:00Z" },
  );

  test("each workout's length, sport and distance, on the local day it starts", () => {
    expect(whoopWorkouts(bundle, "Europe/Berlin")).toEqual([
      { device: "WHOOP", day: "2026-11-02", minutes: 45.5, sport: "running", km: 8.25 },
      { device: "WHOOP", day: "2026-11-03", minutes: 30, sport: "workout", km: null },
    ]);
  });

  test("no bundle gives no workouts", () => {
    expect(whoopWorkouts(null, "Europe/Berlin")).toEqual([]);
  });
});
