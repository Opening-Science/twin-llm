import { expect, test } from "bun:test";

import { buildGoogleHealthFhirBundle } from "@/infrastructure/open-twin-adapters/google-health";

import {
  observationCharts,
  observationSeries,
  type DayObservation,
} from "../charts/your-day-observations";
import { rangeDayCharts } from "../range/range-metrics";
import { readPersonalRange } from "./your-day-personal-range";
import { readPersonalReplay } from "./your-day-personal-reader";

const day = "2026-01-02";
const at = (time: string) => `${day}T${time}:00Z`;
const SLEEP = "Stage duration";
const ACTIVITY = "Duration at this activity level";

/** A synthetic Google Health day: two sleep stages (60 and 90 min), then 15 active minutes. */
const bundle = buildGoogleHealthFhirBundle(
  [
    {
      dataPoints: [
        {
          name: "users/me/dataTypes/sleep/dataPoints/synthetic",
          sleep: {
            interval: { startTime: at("01:00"), endTime: at("03:30") },
            type: "stages",
            stages: [
              { type: "LIGHT", startTime: at("01:00"), endTime: at("02:00") },
              { type: "DEEP", startTime: at("02:00"), endTime: at("03:30") },
            ],
          },
        },
        {
          name: "users/me/dataTypes/activity-level/dataPoints/synthetic",
          activityLevel: {
            activityLevelType: "VERY_ACTIVE",
            interval: { startTime: at("07:15"), endTime: at("07:30") },
          },
        },
      ],
    },
  ],
  { subjectKey: "test-subject", timestamp: at("20:00") },
);

const deps = {
  readPersonalDayObservations: async () => [],
  readPersonalObservationPage: async () => [],
  getOuraHistoryBundle: async () => null,
  getWhoopHistoryBundle: async () => null,
  getGoogleHealthHistoryBundle: async () => bundle,
  append: async () => undefined,
};
const readDay = () => readPersonalReplay(deps, "actor", "user", day, "UTC");
const readRange = () => readPersonalRange(deps, "actor", "user", [day], "UTC");

test("a day keeps Google Health's sleep-stage and activity minutes on two cards", async () => {
  const { observations } = await readDay();
  // Both come under the one vendor code: the case this test is about.
  const shared = observations.filter(({ code }) => code === "duration");
  expect(new Set(shared.map(({ label }) => label))).toEqual(new Set([SLEEP, ACTIVITY]));
  const cards = observationCharts(shared).map(({ label, observations: rows }) => [
    label,
    rows?.map(({ value }) => value),
  ]);
  expect(cards).toEqual([
    [SLEEP, [60, 90]],
    [ACTIVITY, [15]],
  ]);
});

test("a range never shows active minutes as sleep, and each card finds its own day", async () => {
  const [{ metrics }, { observations }] = await Promise.all([readRange(), readDay()]);
  const metric = (label: string) => metrics.find((one) => one.label === label)!;
  expect(metric(SLEEP).values).toEqual([90]);
  expect(metric(ACTIVITY).values).toEqual([15]);
  const charts = observationCharts(observations);
  for (const label of [SLEEP, ACTIVITY])
    expect(rangeDayCharts([metric(label)], charts).map((chart) => chart.label)).toEqual([
      label,
    ]);
});

test("other codes are named as before, so saved chart picks still find them", async () => {
  const { observations } = await readDay();
  const [row] = observations.filter(({ code }) => code === "duration");
  const other: DayObservation = { ...row!, code: "readiness-score", label: "Readiness" };
  expect(observationSeries(other)).toBe(
    JSON.stringify([
      "wearable:Google Health",
      [other.codeSystem, "readiness-score"],
      "min",
      "day",
    ]),
  );
  expect(observationSeries({ ...other, label: "Readiness score" })).toBe(
    observationSeries(other),
  );
});

test("a workout's figures, an ECG's and the day's own stay on cards of their own", async () => {
  const interval = (from: string, to: string) => ({
    startTime: at(from),
    endTime: at(to),
  });
  const google = buildGoogleHealthFhirBundle(
    [
      {
        dataPoints: [
          {
            name: "users/me/dataTypes/exercise/dataPoints/synthetic",
            exercise: {
              interval: interval("08:00", "09:00"),
              exerciseType: "RUNNING",
              displayName: "Morning run",
              metricsSummary: {
                averageHeartRateBeatsPerMinute: "150",
                distanceMillimeters: 10_000_000,
                activeZoneMinutes: "40",
              },
            },
          },
          {
            name: "users/me/dataTypes/electrocardiogram/dataPoints/synthetic",
            electrocardiogram: {
              interval: interval("12:00", "12:01"),
              beatsPerMinuteAvg: "61",
            },
          },
          {
            name: "users/me/dataTypes/distance/dataPoints/synthetic",
            distance: { interval: interval("15:00", "15:10"), millimeters: "500000" },
          },
          {
            name: "users/me/dataTypes/active-zone-minutes/dataPoints/synthetic",
            activeZoneMinutes: {
              interval: interval("15:00", "15:10"),
              activeZoneMinutes: "5",
            },
          },
        ],
      },
    ],
    { subjectKey: "test-subject", timestamp: at("20:00") },
  );
  const own = { ...deps, getGoogleHealthHistoryBundle: async () => google };
  const expected = {
    "Average heart rate (workout)": 150,
    "Average heart rate (ECG)": 61,
    "Distance (workout)": 10_000,
    Distance: 500,
    "Active zone minutes (workout)": 40,
    "Active zone minutes": 5,
  };
  const { observations } = await readPersonalReplay(own, "actor", "user", day, "UTC");
  const charts = observationCharts(observations);
  const { metrics } = await readPersonalRange(own, "actor", "user", [day], "UTC");
  for (const [label, value] of Object.entries(expected)) {
    const cards = charts.filter((chart) => chart.label === label);
    expect(cards.map((c) => c.observations?.map((row) => row.value))).toEqual([[value]]);
    const ranged = metrics.filter((metric) => metric.label === label);
    expect(rangeDayCharts(ranged, charts)).toEqual(cards);
    expect(ranged).toHaveLength(1);
  }
  // The day's own distance keeps its name, so a saved pick still finds it.
  const distance = observations.find(({ label }) => label === "Distance")!;
  expect(observationSeries(distance)).toBe(
    JSON.stringify([
      "wearable:Google Health",
      [distance.codeSystem, "distance"],
      "m",
      "day",
    ]),
  );
});

test("the label counts for Google Health's own codes only", async () => {
  const { observations } = await readDay();
  const [row] = observations.filter(({ code }) => code === "duration");
  const other = { ...row!, codeSystem: "http://opentwin.ch/fhir/CodeSystem/oura" };
  expect(observationSeries({ ...other, label: "Another label" })).toBe(
    observationSeries(other),
  );
});
