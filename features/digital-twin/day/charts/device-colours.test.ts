import { describe, expect, test } from "bun:test";

import { SYSTEMS } from "@open-twin/fhir-core";
import { GOOGLE_HEALTH_MEASUREMENTS } from "@open-twin/provider-google-health";
import { OURA_MEASUREMENTS } from "@open-twin/provider-oura";
import { WHOOP_MEASUREMENTS } from "@open-twin/provider-whoop";
import type { Observation } from "fhir/r4";

import {
  SYNTHETIC_ANGLE_ROW,
  SYNTHETIC_DISTANCE_ROW,
  SYNTHETIC_EFFECTIVE,
  SYNTHETIC_HEIGHT_ROW,
  SYNTHETIC_PROPERTY_ROWS,
} from "@/features/vitronic/fixtures/synthetic-measurements";
import { SYNTHETIC_GOOGLE_HEALTH_RESPONSES } from "@/features/google-health/fixtures/synthetic-sync-responses";
import { buildGoogleHealthFhirBundle } from "@/infrastructure/open-twin-adapters/google-health";
import { buildVitronicFhirBundle } from "@/infrastructure/open-twin-adapters/vitronic";
import { buildWhoopFhirBundle } from "@/infrastructure/open-twin-adapters/whoop";

import { DEVICE_COLOURS, deviceColour } from "./device-colours";
import { readingCategory } from "./your-day-category";

/**
 * Every coding with a number that Oura, WHOOP and Google Health write, from
 * the adapters' own measurement catalogues (open-twin declares each one with
 * its place in the record). Codings without a number never become a reading.
 */
const connectorCodings = [
  OURA_MEASUREMENTS,
  WHOOP_MEASUREMENTS,
  GOOGLE_HEALTH_MEASUREMENTS,
]
  .flatMap((catalogue) => catalogue.declarations)
  .filter((declaration) => declaration.valueType === "quantity")
  .map(({ coding }) => [coding.system, coding.code] as const);

/**
 * Vitronic has no catalogue, so its codes come from a synthetic scan built by
 * the real adapter; its body measurements are all vitals by system anyway.
 */
const vitronicCodings = (
  buildVitronicFhirBundle(
    {
      scanId: "7",
      effectiveDateTime: SYNTHETIC_EFFECTIVE,
      lists: {
        properties: [...SYNTHETIC_PROPERTY_ROWS],
        height: [SYNTHETIC_HEIGHT_ROW],
        distance: [SYNTHETIC_DISTANCE_ROW],
        angle: [SYNTHETIC_ANGLE_ROW],
      },
    },
    {
      subjectKey: ["synthetic", "subject", "1"].join("-"),
      timestamp: "2026-07-10T12:05:00Z",
    },
  ).bundle.entry ?? []
)
  .map(({ resource }) => resource)
  .filter((resource): resource is Observation => resource?.resourceType === "Observation")
  .flatMap((observation) => [observation, ...(observation.component ?? [])])
  .flatMap(({ code }) => code.coding ?? [])
  .map(({ system, code }) => [system, code] as const);

/**
 * WHOOP's workouts come from this repo's own mapper, not open-twin's, so the
 * catalogue does not know them: one synthetic workout with every field
 * filled, through the real WHOOP bundle. (The host's Oura, Google Health and WHOOP
 * sleep-period files write no numbered code of their own.)
 */
const whoopWorkoutCodings = (
  buildWhoopFhirBundle(
    {
      recovery: [],
      cycles: [],
      sleep: [],
      workouts: [
        {
          id: "synthetic-workout",
          start: "2026-10-27T07:00:00Z",
          end: "2026-10-27T07:45:00Z",
          sport_name: "running",
          score: {
            strain: 9.1,
            average_heart_rate: 142,
            max_heart_rate: 171,
            kilojoule: 1800,
            percent_recorded: 100,
            distance_meter: 7200,
            altitude_gain_meter: 40,
            altitude_change_meter: 5,
            zone_durations: {
              zone_zero_milli: 60000,
              zone_one_milli: 300000,
              zone_two_milli: 900000,
              zone_three_milli: 900000,
              zone_four_milli: 420000,
              zone_five_milli: 120000,
            },
          },
        },
      ],
    },
    { subjectKey: "synthetic-subject", timestamp: "2026-10-27T08:00:00Z" },
  ).entry ?? []
)
  .map(({ resource }) => resource)
  .filter((resource): resource is Observation => resource?.resourceType === "Observation")
  .flatMap((observation) => observation.component ?? [])
  .filter((component) => component.valueQuantity !== undefined)
  .flatMap(({ code }) => code.coding ?? [])
  .map(({ system, code }) => [system, code] as const);

describe("the connectors' colour table", () => {
  test("names the code systems the adapters write", () => {
    expect(Object.keys(DEVICE_COLOURS).toSorted()).toEqual(
      [SYSTEMS.LOINC, SYSTEMS.OURA, SYSTEMS.WHOOP, SYSTEMS.GOOGLE_HEALTH].toSorted(),
    );
  });

  test("gives every code a connector can write a colour, teal only by choice", () => {
    expect(connectorCodings.length).toBeGreaterThan(150);
    expect(vitronicCodings.length).toBeGreaterThan(5);
    expect(whoopWorkoutCodings.length).toBe(11);
    const missing = [...connectorCodings, ...whoopWorkoutCodings, ...vitronicCodings]
      .filter(([system, code]) => deviceColour(system, code) === undefined)
      .map(([system, code]) => `${system}|${code}`);
    expect(missing).toEqual([]);
  });

  test("lists nothing the connectors no longer write, beyond LOINC's own", () => {
    const written = new Set(
      [...connectorCodings, ...whoopWorkoutCodings].map(
        ([system, code]) => `${system}|${code}`,
      ),
    );
    const stale = Object.entries(DEVICE_COLOURS)
      .filter(([system]) => system !== SYSTEMS.LOINC)
      .flatMap(([system, codes]) => [...codes.keys()].map((code) => `${system}|${code}`))
      .filter((key) => !written.has(key));
    expect(stale).toEqual([]);
  });

  test("the readings a reader found teal now match their area", () => {
    const of = (codeSystem: string, code: string, label = code) =>
      readingCategory({ id: `observations:${code}`, codeSystem, code, label });
    expect(of(SYSTEMS.GOOGLE_HEALTH, "deep-sleep-rmssd")).toBe("hrv");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "stage-minutes-deep")).toBe("sleep");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "stage-minutes-rem")).toBe("sleep");
    expect(of(SYSTEMS.LOINC, "93829-0", "REM sleep duration")).toBe("sleep");
    expect(of(SYSTEMS.LOINC, "93831-6", "Deep sleep duration")).toBe("sleep");
    expect(of(SYSTEMS.LOINC, "93830-8", "Light sleep duration")).toBe("sleep");
    expect(of(SYSTEMS.OURA, "high-activity-met-minutes")).toBe("activity");
    expect(of(SYSTEMS.OURA, "activity-score", "Oura Activity Score")).toBe("activity");
    expect(of(SYSTEMS.WHOOP, "cycle-average-heart-rate")).toBe("heart");
    expect(of(SYSTEMS.WHOOP, "workout-strain")).toBe("activity");
    expect(of(SYSTEMS.WHOOP, "workout-distance")).toBe("activity");
    expect(
      of(SYSTEMS.WHOOP, "workout-hr-zone-3", "WHOOP heart rate zone 3 duration"),
    ).toBe("activity");
    expect(of(SYSTEMS.WHOOP, "workout-max-heart-rate")).toBe("heart");
    expect(of(SYSTEMS.WHOOP, "sleep-efficiency")).toBe("sleep");
    expect(of(SYSTEMS.WHOOP, "sleep-performance")).toBe("sleep");
    expect(of(SYSTEMS.WHOOP, "recovery-score")).toBe("recovery");
    expect(of(SYSTEMS.WHOOP, "day-strain")).toBe("activity");
    expect(of(SYSTEMS.WHOOP, "spo2-percentage")).toBe("vitals");
    expect(of(SYSTEMS.OURA, "sleep-score")).toBe("sleep");
    expect(of(SYSTEMS.OURA, "readiness-score")).toBe("readiness");
    expect(of(SYSTEMS.OURA, "stress-high")).toBe("recovery");
    expect(of(SYSTEMS.OURA, "temperature-deviation")).toBe("vitals");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "non-rem-heart-rate")).toBe("heart");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "heart-rate-zone-peak-max")).toBe("heart");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "time-in-heart-rate-zone")).toBe("activity");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "daily-vo2-max")).toBe("vitals");
    expect(of(SYSTEMS.GOOGLE_HEALTH, "total-fat")).toBe("vitals");
    expect(of(SYSTEMS.LOINC, "103222-6", "Heart rate.minimum")).toBe("heart");
    expect(of(SYSTEMS.LOINC, "41981-2", "Calories burned")).toBe("activity");
    // A readiness contributor named after a reading is a score, not that reading.
    expect(of(SYSTEMS.OURA, "resting-heart-rate", "Resting heart rate")).toBe(
      "readiness",
    );
    expect(of(SYSTEMS.OURA, "sleep-average-breath")).toBe("vitals");
    expect(of(SYSTEMS.VITRONIC, "torso.shoulder.M")).toBe("vitals");
  });

  test("German glucose names count inside a compound word", () => {
    const of = (label: string) => readingCategory({ id: "observations:lab", label });
    expect(of("Nüchternglukose")).toBe("glucose");
    expect(of("Blutzuckerwert")).toBe("glucose");
    expect(of("Glucose-6-phosphate dehydrogenase")).toBe("vitals");
  });
});

describe("Google Health's one code with two meanings", () => {
  // The fixture's night in stages, and one activity level, through the real bundle.
  const observations = (
    buildGoogleHealthFhirBundle(
      [
        ...SYNTHETIC_GOOGLE_HEALTH_RESPONSES,
        {
          dataPoints: [
            {
              activityLevel: {
                interval: {
                  startTime: "2026-01-08T10:00:00Z",
                  startUtcOffset: "3600s",
                  endTime: "2026-01-08T10:30:00Z",
                  endUtcOffset: "3600s",
                },
                activityLevelType: "LIGHTLY_ACTIVE",
              },
            },
          ],
        },
      ],
      { subjectKey: "synthetic-subject", timestamp: "2026-01-09T00:00:00Z" },
    ).entry ?? []
  )
    .map(({ resource }) => resource)
    .filter(
      (resource): resource is Observation => resource?.resourceType === "Observation",
    );
  const durations = observations
    .flatMap((observation) => observation.component ?? [])
    .flatMap(({ code }) => code.coding ?? [])
    .filter(
      ({ system, code }) => system === SYSTEMS.GOOGLE_HEALTH && code === "duration",
    );

  test("a sleep stage's duration is sleep, an activity level's is activity", () => {
    const of = (display: string | undefined) =>
      readingCategory({
        id: "observations:duration",
        codeSystem: SYSTEMS.GOOGLE_HEALTH,
        code: "duration",
        label: display ?? "duration",
      });
    const stage = durations.find(({ display }) => display === "Stage duration");
    const level = durations.find(
      ({ display }) => display === "Duration at this activity level",
    );
    expect(stage).toBeDefined();
    expect(level).toBeDefined();
    expect(of(stage?.display)).toBe("sleep");
    expect(of(level?.display)).toBe("activity");
  });
});
