import { describe, expect, test } from "bun:test";
import { type OuraTypedData } from "@open-twin/provider-oura";
import type { health_v4 } from "googleapis";

import { buildGoogleHealthFhirBundle } from "@/infrastructure/open-twin-adapters/google-health";
import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";
import {
  buildWhoopFhirBundle,
  type WhoopHostPayload,
} from "@/infrastructure/open-twin-adapters/whoop";

import { type DayObservation } from "../day/charts/your-day-observations";
import {
  connectedDayObservations,
  importedDayObservations,
} from "../day/data/your-day-personal-observations";
import {
  personalRecapDays,
  RECAP_PRIMARY,
  type SleepPeriod,
  type Workout,
} from "./recap-personal";
import { ouraSleepPeriods } from "./recap-personal-history";

/**
 * Every fixture here is a small made-up provider record run through the same
 * bundle builders and `connectedDayObservations` as production, so the rows
 * carry the codes, units and timings the providers really send. No real
 * wearer or record id.
 */
const DAY = "2026-11-02";
const ZONE = "Europe/Berlin";
const SUBJECT = "synthetic-subject-a";
const META = { subjectKey: SUBJECT, timestamp: "2026-11-03T00:00:00Z" };

type OuraSleepRecord = Extract<OuraTypedData, { type: "sleep" }>["data"]["data"][number];

type OuraSleep = Readonly<{
  id: string;
  type: OuraSleepRecord["type"];
  start: string;
  end: string;
  /** Null when Oura sent no total for it. */
  sleepSeconds: number | null;
  hrv: number;
  lowest: number;
}>;

/** The main night, 23:40 to 07:10 Berlin time. */
const NIGHT: OuraSleep = {
  id: "sleep-synthetic-night",
  type: "long_sleep",
  start: "2026-11-01T23:40:00+01:00",
  end: "2026-11-02T07:10:00+01:00",
  sleepSeconds: 26_460,
  hrv: 48.6,
  lowest: 51,
};

/** An afternoon nap the same day, synced after the night. */
const NAP: OuraSleep = {
  id: "sleep-synthetic-nap",
  type: "late_nap",
  start: "2026-11-02T14:00:00+01:00",
  end: "2026-11-02T14:40:00+01:00",
  sleepSeconds: 2_100,
  hrv: 71,
  lowest: 58,
};

const ouraActivity = (steps: number): OuraTypedData => ({
  type: "daily_activity",
  data: {
    next_token: null,
    data: [
      {
        id: "activity-synthetic-1",
        day: DAY,
        timestamp: `${DAY}T00:00:00+01:00`,
        steps,
        contributors: {},
      },
    ],
  },
});

const ouraBundle = (sleeps: readonly OuraSleep[], steps?: number) => {
  const data: OuraTypedData[] = [
    {
      type: "sleep",
      data: {
        next_token: null,
        data: sleeps.map((sleep) => ({
          id: sleep.id,
          day: DAY,
          type: sleep.type,
          bedtime_start: sleep.start,
          bedtime_end: sleep.end,
          total_sleep_duration: sleep.sleepSeconds,
          average_hrv: sleep.hrv,
          lowest_heart_rate: sleep.lowest,
        })),
      },
    },
    ...(steps === undefined ? [] : [ouraActivity(steps)]),
  ];
  return buildOuraFhirBundle(
    data,
    { types: ["sleep", "daily_activity"], start_date: DAY, end_date: DAY },
    META,
  );
};

const oura = (sleeps: readonly OuraSleep[], steps?: number): DayObservation[] =>
  connectedDayObservations(ouraBundle(sleeps, steps), "Oura", DAY, ZONE);

/** The day as the Recap's reader builds it: readings and periods from one bundle. */
const synced = (sleeps: readonly OuraSleep[]) =>
  one(oura(sleeps), ouraSleepPeriods(ouraBundle(sleeps), ZONE));

const ouraPeriod = (sleep: OuraSleep): SleepPeriod => ({
  device: "Oura",
  day: DAY,
  start: new Date(sleep.start).toISOString(),
  end: new Date(sleep.end).toISOString(),
});

const WHOOP_PAYLOAD: WhoopHostPayload = {
  recovery: [
    {
      cycle_id: "2001",
      sleep_id: "sleep-w",
      created_at: "2026-11-02T06:30:00.000Z",
      score_state: "SCORED",
      score: { recovery_score: 70, resting_heart_rate: 58, hrv_rmssd_milli: 61 },
    },
  ],
  cycles: [],
  sleep: [],
  workouts: [],
};

const whoop = (): DayObservation[] =>
  connectedDayObservations(buildWhoopFhirBundle(WHOOP_PAYLOAD, META), "WHOOP", DAY, ZONE);

/** A Google time interval on a UTC+1 clock, from local clock times on DAY. */
const local = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const utc = new Date(Date.UTC(2026, 10, 2, hours - 1, minutes));
  return { time: utc.toISOString(), offset: "3600s" };
};

const interval = (from: string, to: string) => ({
  startTime: local(from).time,
  startUtcOffset: "3600s",
  endTime: local(to).time,
  endUtcOffset: "3600s",
});

const googleSteps = (from: string, to: string, count: number) => ({
  dataSource: { recordingMethod: "DERIVED", platform: "FITBIT" },
  steps: { interval: interval(from, to), count: String(count) },
});

const googleRun = (from: string, to: string, steps: number) => ({
  dataSource: { recordingMethod: "MANUAL", platform: "FITBIT" },
  exercise: {
    displayName: "Run",
    exerciseType: "RUNNING",
    interval: interval(from, to),
    metricsSummary: { steps: String(steps) },
  },
});

const googleHrvSample = (time: string, ms: number) => ({
  dataSource: { recordingMethod: "AUTO_DETECTED", platform: "FITBIT" },
  heartRateVariability: {
    sampleTime: { physicalTime: local(time).time, utcOffset: "3600s" },
    rootMeanSquareOfSuccessiveDifferencesMilliseconds: ms,
  },
});

const GOOGLE_DATE = { year: 2026, month: 11, day: 2 };

const googleDailyHrv = (ms: number) => ({
  dataSource: { recordingMethod: "DERIVED", platform: "FITBIT" },
  dailyHeartRateVariability: {
    date: GOOGLE_DATE,
    averageHeartRateVariabilityMilliseconds: ms,
  },
});

const googleDailyResting = (bpm: number) => ({
  dataSource: { recordingMethod: "DERIVED", platform: "FITBIT" },
  dailyRestingHeartRate: { date: GOOGLE_DATE, beatsPerMinute: String(bpm) },
});

const google = (points: readonly health_v4.Schema$DataPoint[]): DayObservation[] =>
  connectedDayObservations(
    buildGoogleHealthFhirBundle([{ dataPoints: [...points] }], META),
    "Google Health",
    DAY,
    ZONE,
  );

const imported = (
  rows: readonly Readonly<{
    code: string;
    display: string;
    unit: string;
    value: number;
    at: string;
    precision: "instant" | "day";
  }>[],
): DayObservation[] =>
  importedDayObservations(
    rows.map((one, index) => ({
      id: `synthetic-${index}`,
      datasetId: "synthetic-import",
      code: one.code,
      codeSystem: "http://loinc.org",
      display: one.display,
      unit: one.unit,
      value: one.value,
      effectiveAt: new Date(one.at),
      effectivePrecision: one.precision,
    })),
    DAY,
    ZONE,
  );

const importedSleep = (minutes: number) =>
  imported([
    {
      code: "93832-4",
      display: "Sleep duration",
      unit: "min",
      value: minutes,
      at: `${DAY}T00:00:00.000Z`,
      precision: "day",
    },
  ]);

const one = (rows: readonly DayObservation[], periods: readonly SleepPeriod[] = []) =>
  personalRecapDays([DAY], rows, periods, ZONE)[0]!;

describe("personal recap days", () => {
  test("an Oura night fills sleep and HRV, and names Oura", () => {
    const day = one(oura([NIGHT]));
    expect(day.day).toMatchObject({ sleepMinutes: 441, hrvMs: 49 });
    expect(day.sources).toMatchObject({ sleep: "Oura", hrv: "Oura" });
  });

  test("Oura's lowest overnight heart rate stands in for resting, as Oura's app shows it", () => {
    // Oura sends 103222-6 "Heart rate.minimum" for the night.
    expect(one(oura([NIGHT])).day.restingHr).toBe(NIGHT.lowest);
    expect(one(oura([NIGHT])).sources.heart).toBe("Oura");
    // Oura comes first for heart, so WHOOP's recovery does not replace it.
    expect(one([...oura([NIGHT]), ...whoop()]).sources.heart).toBe("Oura");
    // The night's reading, never a nap's.
    expect(one(oura([NIGHT, NAP])).day.restingHr).toBe(NIGHT.lowest);
  });

  test("a nap synced after the night never replaces the night", () => {
    const rows = oura([NIGHT, NAP]);
    expect(one(rows).day).toMatchObject({ sleepMinutes: 441, hrvMs: 49 });
    expect(one(rows, [ouraPeriod(NAP), ouraPeriod(NIGHT)]).day).toMatchObject({
      sleepMinutes: 441,
      hrvMs: 49,
      bedtime: 340,
      wake: 430,
    });
  });

  test("a day with only a nap has no night, with or without its period", () => {
    const empty = {
      sleepMinutes: null,
      hrvMs: null,
      restingHr: null,
      bedtime: null,
      wake: null,
    };
    expect(one(oura([NAP]), [ouraPeriod(NAP)]).day).toMatchObject(empty);
    expect(one(oura([NAP])).day).toMatchObject(empty);
    // Oura's word goes first, even for a nap late in the evening.
    const evening: OuraSleep = {
      ...NAP,
      start: "2026-11-02T21:00:00+01:00",
      end: "2026-11-02T21:40:00+01:00",
    };
    const marked = { ...ouraPeriod(evening), nap: true as const };
    expect(one(oura([evening]), [marked]).day).toMatchObject(empty);
  });

  test("a deleted sleep never replaces the night, however long", () => {
    const deleted: OuraSleep = {
      ...NIGHT,
      id: "sleep-synthetic-deleted",
      type: "deleted",
      start: "2026-11-01T22:30:00+01:00",
      end: "2026-11-02T07:30:00+01:00",
      sleepSeconds: 30_000,
      hrv: 30,
      lowest: 80,
    };
    const night = {
      sleepMinutes: 441,
      hrvMs: 49,
      restingHr: 51,
      bedtime: 340,
      wake: 430,
    };
    expect(synced([NIGHT, deleted]).day).toMatchObject(night);
    expect(synced([deleted, NIGHT]).day).toMatchObject(night);
  });

  test("a nap without a total gives no HRV or heart rate either", () => {
    expect(synced([{ ...NAP, sleepSeconds: null }]).day).toMatchObject({
      sleepMinutes: null,
      hrvMs: null,
      restingHr: null,
      bedtime: null,
    });
  });

  test("an evening nap never fills in for a night without a total", () => {
    const evening: OuraSleep = {
      ...NAP,
      start: "2026-11-02T21:00:00+01:00",
      end: "2026-11-02T21:40:00+01:00",
    };
    expect(synced([{ ...NIGHT, sleepSeconds: null }, evening]).day).toMatchObject({
      sleepMinutes: null,
      hrvMs: 49,
      restingHr: 51,
      bedtime: 340,
    });
  });

  test("an Oura nap leaves the night to the next device", () => {
    const whoopNight: SleepPeriod = { ...ouraPeriod(NIGHT), device: "WHOOP" };
    const day = one([...oura([NAP]), ...whoop()], [ouraPeriod(NAP), whoopNight]);
    expect(day.day).toMatchObject({ hrvMs: 61, restingHr: 58, bedtime: 340 });
    expect(day.sources).toMatchObject({ hrv: "WHOOP", heart: "WHOOP", rhythm: "WHOOP" });
  });

  test("a long sleep by day counts, and so does a short imported total", () => {
    const byDay: OuraSleep = {
      ...NIGHT,
      start: "2026-11-02T09:30:00+01:00",
      end: "2026-11-02T16:00:00+01:00",
      sleepSeconds: 21_600,
    };
    expect(one(oura([byDay]), [ouraPeriod(byDay)]).day).toMatchObject({
      sleepMinutes: 360,
      bedtime: 930,
    });
    expect(one(importedSleep(150)).day.sleepMinutes).toBe(150);
  });

  test("sleep, HRV and bedtime describe the same sleep: the longest period", () => {
    // A broken night: the second half is longer in bed and holds more sleep.
    const first: OuraSleep = {
      ...NIGHT,
      id: "sleep-synthetic-first",
      end: "2026-11-02T01:40:00+01:00",
      sleepSeconds: 6_600,
      hrv: 40,
    };
    const second: OuraSleep = {
      ...NIGHT,
      id: "sleep-synthetic-second",
      type: "sleep",
      start: "2026-11-02T02:10:00+01:00",
      sleepSeconds: 17_400,
      hrv: 55,
    };
    const day = one(oura([second, first]), [ouraPeriod(first), ouraPeriod(second)]);
    // 02:10 is 490 minutes after 18:00.
    expect(day.day).toMatchObject({ sleepMinutes: 290, hrvMs: 55, bedtime: 490 });
  });

  test("WHOOP alone fills heart and HRV from its recovery", () => {
    const day = one(whoop());
    expect(day.day).toMatchObject({ restingHr: 58, hrvMs: 61, sleepMinutes: null });
    expect(day.sources).toMatchObject({ heart: "WHOOP", hrv: "WHOOP", sleep: null });
  });

  test("WHOOP's time asleep is its time in bed times its efficiency, per sleep", () => {
    const sleep = {
      id: "sleep-synthetic-w",
      start: "2026-11-01T23:00:00.000Z",
      end: "2026-11-02T06:30:00.000Z",
      timezone_offset: "+01:00",
      nap: false,
      score_state: "SCORED",
      score: {
        stage_summary: { total_in_bed_time_milli: 27_000_000 },
        sleep_performance_percentage: 90,
        sleep_efficiency_percentage: 90,
      },
    };
    const rows = (efficiency?: number) =>
      connectedDayObservations(
        buildWhoopFhirBundle(
          {
            ...WHOOP_PAYLOAD,
            sleep: [
              {
                ...sleep,
                score: { ...sleep.score, sleep_efficiency_percentage: efficiency },
              },
            ],
          } as unknown as WhoopHostPayload,
          META,
        ),
        "WHOOP",
        DAY,
        ZONE,
      );
    // 450 minutes in bed at 90% is 405 minutes asleep.
    expect(one(rows(90)).day.sleepMinutes).toBe(405);
    expect(one(rows(90)).sources.sleep).toBe("WHOOP");
    // Without its efficiency the sleep stays empty rather than guessed.
    expect(one(rows(undefined)).day.sleepMinutes).toBeNull();
    // Oura still comes first for sleep.
    expect(one([...rows(90), ...oura([NIGHT])]).day.sleepMinutes).toBe(441);
  });

  test("Google's daily HRV average wins over its later 5-minute samples", () => {
    const day = one(
      google([
        googleDailyHrv(39),
        googleHrvSample("08:00", 30),
        googleHrvSample("23:55", 80),
      ]),
    );
    expect(day.day.hrvMs).toBe(39);
    expect(day.sources.hrv).toBe("Google Health");
  });

  test("Google samples alone still give HRV, the later one between equals", () => {
    const day = one(google([googleHrvSample("08:00", 30), googleHrvSample("09:00", 33)]));
    expect(day.day.hrvMs).toBe(33);
  });

  test("Google's daily resting heart rate fills heart", () => {
    const day = one(google([googleDailyResting(55)]));
    expect(day.day.restingHr).toBe(55);
    expect(day.sources.heart).toBe("Google Health");
  });

  test("two devices on one night are never averaged: the primary wins", () => {
    const day = one([...whoop(), ...google([googleDailyHrv(39)]), ...oura([NIGHT])]);
    expect(day.day).toMatchObject({ hrvMs: 49, restingHr: 51, sleepMinutes: 441 });
    expect(day.sources).toMatchObject({ hrv: "Oura", heart: "Oura", sleep: "Oura" });
  });

  test("an imported sleep comes before WHOOP's, after Oura's", () => {
    expect(one(importedSleep(400)).sources.sleep).toBe("imported");
    expect(one([...importedSleep(400), ...oura([NIGHT])]).sources.sleep).toBe("Oura");
    expect(RECAP_PRIMARY.sleep[0]).toBe("Oura");
  });

  test("Oura's daily total is the day's steps", () => {
    const day = one(oura([NIGHT], 9_120));
    expect(day.day.steps).toBe(9_120);
    expect(day.sources.activity).toBe("Oura");
  });

  test("Google steps add up its intervals, not the run's session count too", () => {
    const day = one(
      google([
        googleSteps("08:00", "08:10", 1_000),
        googleSteps("12:00", "12:10", 2_000),
        googleRun("12:00", "12:30", 2_400),
      ]),
    );
    expect(day.day.steps).toBe(3_000);
    expect(day.sources.activity).toBe("Google Health");
  });

  test("an interval that overlaps one already counted is left out", () => {
    const day = one(
      google([
        googleSteps("08:00", "08:30", 1_500),
        googleSteps("08:15", "08:45", 900),
        googleSteps("09:00", "09:10", 300),
      ]),
    );
    expect(day.day.steps).toBe(1_800);
  });

  test("steps never mix two devices", () => {
    const day = one([
      ...google([googleSteps("08:00", "08:10", 1_000)]),
      ...oura([NIGHT], 9_120),
    ]);
    expect(day.day.steps).toBe(9_120);
    expect(day.sources.activity).toBe("Oura");
  });

  test("imported step samples without a daily total leave steps empty", () => {
    // Overlapping phone and watch samples would add up to too many.
    const sample = (at: string, value: number) => ({
      code: "55423-8",
      display: "Steps",
      unit: "{steps}",
      value,
      at,
      precision: "instant" as const,
    });
    const rows = imported([
      sample("2026-11-02T08:00:00.000Z", 1_200),
      sample("2026-11-02T08:00:00.000Z", 1_150),
    ]);
    expect(one(rows).day.steps).toBeNull();
    expect(one(rows).sources.activity).toBeNull();
  });

  test("a unit we can't read is left out, not guessed", () => {
    const odd = importedSleep(400).map((row) => ({ ...row, unit: "{score}" }));
    const day = one(odd);
    expect(day.day.sleepMinutes).toBeNull();
    expect(day.sources.sleep).toBeNull();
  });

  test("bedtimes come from Oura sleep periods, then an imported series", () => {
    const night = ouraPeriod(NIGHT);
    const nap = ouraPeriod(NAP);
    const importedNight: SleepPeriod = {
      ...night,
      device: "imported",
      start: "2026-11-01T21:00:00.000Z",
    };
    // 23:40 and 07:10 in Berlin: 340 minutes after 18:00, 430 after midnight.
    expect(one([], [nap, importedNight, night]).day).toMatchObject({
      bedtime: 340,
      wake: 430,
    });
    expect(one([], [nap, importedNight, night]).sources.rhythm).toBe("Oura");
    expect(one([], [importedNight]).sources.rhythm).toBe("imported");
  });

  test("WHOOP's main sleep gives bedtimes only after Oura and an imported series", () => {
    const night = ouraPeriod(NIGHT);
    const whoopNight: SleepPeriod = { ...night, device: "WHOOP" };
    const importedNight: SleepPeriod = { ...night, device: "imported" };
    expect(one([], [whoopNight]).day).toMatchObject({ bedtime: 340, wake: 430 });
    expect(one([], [whoopNight]).sources.rhythm).toBe("WHOOP");
    expect(one([], [whoopNight, importedNight]).sources.rhythm).toBe("imported");
    expect(one([], [whoopNight, night]).sources.rhythm).toBe("Oura");
  });

  test("with no sleep periods, rhythm drops out", () => {
    const day = one(oura([NIGHT]));
    expect(day.day).toMatchObject({ bedtime: null, wake: null });
    expect(day.sources.rhythm).toBeNull();
  });

  test("a day with nothing stays a row of gaps, and other days don't leak in", () => {
    const days = personalRecapDays(["2026-11-01", DAY], oura([NIGHT]), [], ZONE);
    expect(days.map((each) => each.day.date)).toEqual(["2026-11-01", DAY]);
    expect(Object.values(days[0]!.day).filter((value) => value !== null)).toEqual([
      "2026-11-01",
    ]);
    expect(days[1]!.day.sleepMinutes).toBe(441);
  });

  test("glucose and walks have no source yet, nor active minutes without WHOOP", () => {
    const day = one(oura([NIGHT], 9_120)).day;
    expect([day.glucoseInRange, day.walkKm, day.walkMinutes, day.activeMinutes]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  test("active minutes are the day's WHOOP workouts added up", () => {
    const workouts: Workout[] = [
      { device: "WHOOP", day: DAY, minutes: 45.5, sport: "running", km: 8.25 },
      { device: "WHOOP", day: DAY, minutes: 30, sport: "yoga", km: null },
      { device: "WHOOP", day: "2026-11-01", minutes: 60, sport: "cycling", km: 25 },
    ];
    const day = personalRecapDays([DAY], whoop(), [], ZONE, workouts)[0]!;
    expect(day.day.activeMinutes).toBe(76);
    // The day keeps its own workouts, with sport and distance, for the walk and run card.
    expect(day.workouts).toEqual(workouts.slice(0, 2));
    // No steps from WHOOP, so the activity card names WHOOP for its minutes.
    expect(day.day.steps).toBeNull();
    expect(day.sources.activity).toBe("WHOOP");
  });

  test("a day WHOOP recorded without a workout is 0 active minutes", () => {
    expect(one(whoop()).day.activeMinutes).toBe(0);
  });

  test("steps keep naming their own device when WHOOP adds the minutes", () => {
    const workouts: Workout[] = [
      { device: "WHOOP", day: DAY, minutes: 20, sport: "walking", km: null },
    ];
    const day = personalRecapDays(
      [DAY],
      [...oura([NIGHT], 9_120), ...whoop()],
      [],
      ZONE,
      workouts,
    )[0]!;
    expect(day.day).toMatchObject({ steps: 9_120, activeMinutes: 20 });
    expect(day.sources.activity).toBe("Oura");
  });
});
