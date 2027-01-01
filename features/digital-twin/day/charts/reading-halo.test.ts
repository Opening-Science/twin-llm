import { expect, test } from "bun:test";

import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";
import { type ReplayReading } from "@/packages/query-tools/replay/items";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";

import {
  createActiveGlowSelector,
  normalizeGlowCues,
} from "../../replay/replay-glow-cues";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { SENSOR_GLUCOSE_LOINC } from "../glucose-codes";
import { readingHaloIntensity } from "./reading-halo";
import { type DayObservation } from "./your-day-observations";
import { buildPickerCatalog } from "./your-day-picker-catalog";

const MINUTE = 60_000;
const fixture = (date: string) => {
  const found = yourDayReplayFixtures().find(({ selection }) => selection.day === date);
  if (!found) throw new Error(`Missing ${date}`);
  return found.chartData.day;
};
const cuesOf = (day: ReplayDay, id: string, rows: readonly DayObservation[] = []) => {
  const chart = buildPickerCatalog([day], [], rows).charts.find((one) => one.id === id);
  return chart?.glowCues?.({ day }) ?? null;
};
const withReadings = (day: ReplayDay, readings: readonly ReplayReading[]): ReplayDay => ({
  ...day,
  readings: [...readings],
});

test("heart rate and glucose each light their organ, and the other charts light none", () => {
  const day = fixture("2026-10-27");
  const heart = cuesOf(day, "heart_rate")!;
  const glucose = cuesOf(day, "glucose")!;
  expect(heart[0]).toMatchObject({ system: "cardiovascular", groups: ["heart"] });
  expect(glucose[0]).toMatchObject({ system: "metabolic", groups: ["pancreas"] });
  // The replay takes every one of them as it is.
  const lists = [heart, glucose].map((cues, index) => ({
    chartId: `${index}`,
    selection: day,
    cues,
  }));
  expect(normalizeGlowCues(lists, day)).toHaveLength(heart.length + glucose.length);
  for (const id of ["steps", "resting_heart_rate", "hrv_rmssd"])
    expect(cuesOf(day, id)).toBeNull();
});

test("the halo follows the reading under the cursor, in one colour", () => {
  const day = fixture("2026-10-27");
  const cues = cuesOf(day, "heart_rate")!;
  expect(new Set(cues.map(({ color }) => color)).size).toBe(1);
  const active = createActiveGlowSelector(cues);
  const readings = day.readings.filter(({ stream }) => stream === "heart_rate");
  for (const reading of readings) {
    if (reading.availability !== "available") continue;
    const shown = active(Date.parse(reading.at));
    expect(shown.map(({ intensity }) => intensity)).toEqual([
      readingHaloIntensity("heart", reading.value),
    ]);
  }
  expect(new Set(cues.map(({ intensity }) => intensity)).size).toBeGreaterThan(3);
});

test("the strength rises with the number and stays within its scale", () => {
  expect(readingHaloIntensity("heart", 120)).toBeGreaterThan(
    readingHaloIntensity("heart", 60),
  );
  expect(readingHaloIntensity("glucose", 180)).toBeGreaterThan(
    readingHaloIntensity("glucose", 90),
  );
  for (const kind of ["heart", "glucose"] as const) {
    expect(readingHaloIntensity(kind, 1)).toBeCloseTo(0.25);
    expect(readingHaloIntensity(kind, 1000)).toBeCloseTo(0.9);
  }
});

test("the halo goes out at a missing reading and when the last one is stale", () => {
  const day = fixture("2026-10-27");
  const template = day.readings.find(
    (one) => one.stream === "heart_rate" && one.availability === "available",
  );
  if (!template || template.availability !== "available") throw new Error("No reading");
  const noon = Date.parse("2026-10-27T12:00:00+01:00");
  const at = (minutes: number, value: number | null): ReplayReading =>
    ({
      ...template,
      id: `reading-${minutes}`,
      at: new Date(noon + minutes * MINUTE).toISOString(),
      interval_min: 15,
      ...(value === null
        ? { value: null, availability: "missing", missing_reason: "device off" }
        : { value }),
    }) as ReplayReading;
  const active = createActiveGlowSelector(
    cuesOf(withReadings(day, [at(0, 60), at(15, null), at(60, 100)]), "heart_rate")!,
  );
  const lit = (minutes: number) => active(noon + minutes * MINUTE).length;
  expect([-1, 0, 14, 15, 59, 60, 89, 90].map(lit)).toEqual([0, 1, 1, 0, 0, 1, 1, 0]);
});

test("a person's own timed sensor glucose gives the same halo, a daily figure none", () => {
  const day = fixture("2026-10-28");
  const row: DayObservation = {
    id: "own-1",
    sourceId: "import-1",
    source: "Synthetic sensor",
    provenance: "imported",
    codeSystem: LOINC_SYSTEM,
    code: SENSOR_GLUCOSE_LOINC,
    label: "Glucose",
    unit: "mg/dL",
    day: day.day,
    at: "2026-10-28T12:00:00+01:00",
    value: 120,
    timing: "observation",
    interval_min: 1,
  };
  const halo = (one: DayObservation) =>
    buildPickerCatalog([day], [], [one])
      .charts.find(({ observations }) => observations?.length)!
      .glowCues?.({ day });
  const startMs = Date.parse(row.at);
  expect(halo(row)).toMatchObject([
    {
      groups: ["pancreas"],
      intensity: readingHaloIntensity("glucose", 120),
      startMs,
      endMs: startMs + 30 * MINUTE,
    },
  ]);
  expect(halo({ ...row, timing: "day" })).toBeUndefined();
});
