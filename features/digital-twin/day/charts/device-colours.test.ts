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
import { buildVitronicFhirBundle } from "@/infrastructure/open-twin-adapters/vitronic";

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

describe("the connectors' colour table", () => {
  test("names the code systems the adapters write", () => {
    expect(Object.keys(DEVICE_COLOURS).toSorted()).toEqual(
      [SYSTEMS.LOINC, SYSTEMS.OURA, SYSTEMS.WHOOP, SYSTEMS.GOOGLE_HEALTH].toSorted(),
    );
  });

  test("gives every code a connector can write a colour, teal only by choice", () => {
    expect(connectorCodings.length).toBeGreaterThan(150);
    expect(vitronicCodings.length).toBeGreaterThan(5);
    const missing = [...connectorCodings, ...vitronicCodings]
      .filter(([system, code]) => deviceColour(system, code) === undefined)
      .map(([system, code]) => `${system}|${code}`);
    expect(missing).toEqual([]);
  });

  test("lists nothing the connectors no longer write, beyond LOINC's own", () => {
    const written = new Set(
      connectorCodings.map(([system, code]) => `${system}|${code}`),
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
