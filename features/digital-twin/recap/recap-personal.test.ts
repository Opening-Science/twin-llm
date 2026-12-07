import { describe, expect, test } from "bun:test";

import { type DayObservation } from "../day/charts/your-day-observations";
import { personalRecapDays, RECAP_PRIMARY, type SleepPeriod } from "./recap-personal";

const LOINC = "http://loinc.org";
const OURA = "http://opentwin.ch/fhir/CodeSystem/oura";
const WHOOP = "http://opentwin.ch/fhir/CodeSystem/whoop";
const GOOGLE = "http://opentwin.ch/fhir/CodeSystem/google-health";
const ZONE = "Europe/Berlin";

/** A synthetic observation, shaped as Your Day's personal reader returns one. */
const row = (
  source: "Oura" | "WHOOP" | "Google Health" | "import",
  fields: Partial<DayObservation> &
    Pick<DayObservation, "code" | "codeSystem" | "unit" | "value">,
): DayObservation => ({
  id: `${source}:${fields.code ?? fields.label}:${fields.at ?? ""}`,
  sourceId: source === "import" ? "import-set:0" : `wearable:${source}`,
  source: source === "import" ? "Imported record" : source,
  provenance: source === "import" ? "imported" : "measured",
  label: "label",
  day: "2026-11-02",
  at: "2026-11-02T06:30:00.000Z",
  timing: "day",
  interval_min: 0,
  ...fields,
});

const ouraSleep = row("Oura", {
  codeSystem: LOINC,
  code: "93832-4",
  unit: "min",
  value: 441,
});
const ouraHrv = row("Oura", {
  codeSystem: OURA,
  code: "sleep-average-hrv",
  unit: "ms",
  value: 48.6,
});
const ouraResting = row("Oura", {
  codeSystem: LOINC,
  code: "40443-4",
  unit: "/min",
  value: 54.2,
});
const whoopResting = row("WHOOP", {
  codeSystem: WHOOP,
  code: "recovery-resting-heart-rate",
  unit: "/min",
  value: 58,
});
const whoopHrv = row("WHOOP", {
  codeSystem: WHOOP,
  code: "hrv-rmssd",
  unit: "ms",
  value: 61,
});
const whoopSleep = row("WHOOP", {
  codeSystem: LOINC,
  code: "93832-4",
  unit: "h",
  value: 6.5,
});
const googleHrv = row("Google Health", {
  codeSystem: GOOGLE,
  code: "heart-rate-variability",
  unit: "ms",
  value: 39,
});
const googleSteps = row("Google Health", {
  codeSystem: LOINC,
  code: "41950-7",
  unit: "{steps}/d",
  value: 8123,
});
const importedSleep = row("import", {
  codeSystem: LOINC,
  code: "93832-4",
  unit: "min",
  value: 400,
});

const one = (rows: readonly DayObservation[], periods: readonly SleepPeriod[] = []) =>
  personalRecapDays(["2026-11-02"], rows, periods, ZONE)[0]!;

describe("personal recap days", () => {
  test("Oura alone fills sleep, heart and HRV, and names Oura", () => {
    const day = one([ouraSleep, ouraHrv, ouraResting]);
    expect(day.day).toMatchObject({ sleepMinutes: 441, hrvMs: 49, restingHr: 54 });
    expect(day.sources).toMatchObject({ sleep: "Oura", hrv: "Oura", heart: "Oura" });
  });

  test("WHOOP alone fills heart and HRV, and its sleep in hours becomes minutes", () => {
    const day = one([whoopResting, whoopHrv, whoopSleep]);
    expect(day.day).toMatchObject({ restingHr: 58, hrvMs: 61, sleepMinutes: 390 });
    expect(day.sources).toMatchObject({ heart: "WHOOP", hrv: "WHOOP", sleep: "WHOOP" });
  });

  test("Google Health alone fills HRV and steps from its daily total", () => {
    const day = one([googleHrv, googleSteps]);
    expect(day.day).toMatchObject({ hrvMs: 39, steps: 8123 });
    expect(day.sources).toMatchObject({
      hrv: "Google Health",
      activity: "Google Health",
    });
  });

  test("two devices on one night are never averaged: the primary wins", () => {
    const day = one([
      whoopHrv,
      ouraHrv,
      whoopResting,
      ouraResting,
      whoopSleep,
      ouraSleep,
    ]);
    expect(day.day).toMatchObject({ hrvMs: 49, restingHr: 54, sleepMinutes: 441 });
    expect(day.sources).toMatchObject({ hrv: "Oura", heart: "Oura", sleep: "Oura" });
  });

  test("an imported sleep comes before WHOOP's, after Oura's", () => {
    expect(one([whoopSleep, importedSleep]).sources.sleep).toBe("imported");
    expect(one([whoopSleep, importedSleep, ouraSleep]).sources.sleep).toBe("Oura");
    expect(RECAP_PRIMARY.sleep[0]).toBe("Oura");
  });

  test("steps add up one device's intervals and never mix two devices", () => {
    const interval = (source: "Oura" | "WHOOP", at: string, value: number) =>
      row(source, {
        codeSystem: LOINC,
        code: "55423-8",
        unit: "{steps}",
        value,
        at,
        timing: "interval",
        interval_min: 60,
      });
    const day = one([
      interval("Oura", "2026-11-02T08:00:00.000Z", 1200),
      interval("Oura", "2026-11-02T09:00:00.000Z", 800),
      interval("WHOOP", "2026-11-02T08:00:00.000Z", 5000),
    ]);
    expect(day.day.steps).toBe(2000);
    expect(day.sources.activity).toBe("Oura");
  });

  test("a resynced value from one device replaces the earlier one", () => {
    const later = { ...ouraHrv, id: "later", at: "2026-11-02T09:00:00.000Z", value: 52 };
    expect(one([ouraHrv, later]).day.hrvMs).toBe(52);
  });

  test("a unit we can't read is left out, not guessed", () => {
    const odd = { ...ouraSleep, unit: "{score}" };
    const day = one([odd]);
    expect(day.day.sleepMinutes).toBeNull();
    expect(day.sources.sleep).toBeNull();
  });

  test("bedtimes come from Oura sleep periods, then an imported series", () => {
    const oura: SleepPeriod = {
      device: "Oura",
      day: "2026-11-02",
      start: "2026-11-01T22:40:00.000Z",
      end: "2026-11-02T06:10:00.000Z",
    };
    const nap: SleepPeriod = {
      ...oura,
      start: "2026-11-02T13:00:00.000Z",
      end: "2026-11-02T13:30:00.000Z",
    };
    const imported: SleepPeriod = {
      ...oura,
      device: "imported",
      start: "2026-11-01T21:00:00.000Z",
    };
    // 23:40 and 07:10 in Berlin: 340 minutes after 18:00, 430 after midnight.
    expect(one([], [nap, imported, oura]).day).toMatchObject({ bedtime: 340, wake: 430 });
    expect(one([], [nap, imported, oura]).sources.rhythm).toBe("Oura");
    expect(one([], [imported]).sources.rhythm).toBe("imported");
  });

  test("with no sleep periods, rhythm drops out", () => {
    const day = one([ouraSleep]);
    expect(day.day).toMatchObject({ bedtime: null, wake: null });
    expect(day.sources.rhythm).toBeNull();
  });

  test("a day with nothing stays a row of gaps, and other days don't leak in", () => {
    const days = personalRecapDays(["2026-11-01", "2026-11-02"], [ouraSleep], [], ZONE);
    expect(days.map((one) => one.day.date)).toEqual(["2026-11-01", "2026-11-02"]);
    expect(Object.values(days[0]!.day).filter((value) => value !== null)).toEqual([
      "2026-11-01",
    ]);
    expect(days[1]!.day.sleepMinutes).toBe(441);
  });

  test("glucose, walks and active minutes have no source yet", () => {
    const day = one([ouraSleep, googleSteps]).day;
    expect([day.glucoseInRange, day.walkKm, day.walkMinutes, day.activeMinutes]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});
