import { localClock } from "@/packages/query-tools/replay/local-time";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { vendorMeasureKey } from "../day/charts/vendor-measures";
import { type DayObservation } from "../day/charts/your-day-observations";
import { type RecapDay } from "./recap-demo";

/**
 * Real-data step 1 for Twin Recap (#1018, .plans/twin-recap-real-data.md):
 * a person's own day observations, as Your Day reads them from imports and
 * the Oura, WHOOP and Google Health bundles, turned into the `RecapDay` rows
 * the story is built from. Pure: observations in, rows out.
 *
 * Two devices on one night are never averaged. Each card kind has a set
 * order of devices, and the first one with a value for that day is used for
 * the whole kind, so a night's sleep never mixes Oura minutes with a WHOOP
 * bedtime. Each row names the device each kind came from, for the receipt.
 *
 * A gap stays a gap: a day with nothing is a row of nulls, a value in a unit
 * we can't read is left out, and nothing is borrowed from another day or
 * device. Glucose, walks with location and active minutes have no source
 * yet, so they stay null and their cards drop out.
 */

export const RECAP_DEVICES = ["Oura", "WHOOP", "Google Health", "imported"] as const;
export type RecapDevice = (typeof RECAP_DEVICES)[number];

export const RECAP_KINDS = ["sleep", "rhythm", "heart", "hrv", "activity"] as const;
export type RecapKind = (typeof RECAP_KINDS)[number];

/**
 * Which device wins, per card kind (Peter, 7 Dec): Oura for sleep and HRV,
 * WHOOP when there is no Oura activity. Bedtimes come from Oura sleep
 * periods, then an imported sleep series; with neither, rhythm drops out.
 */
export const RECAP_PRIMARY: Readonly<Record<RecapKind, readonly RecapDevice[]>> = {
  sleep: ["Oura", "imported", "WHOOP", "Google Health"],
  rhythm: ["Oura", "imported"],
  heart: ["Oura", "WHOOP", "Google Health", "imported"],
  hrv: ["Oura", "WHOOP", "Google Health", "imported"],
  activity: ["Oura", "WHOOP", "Google Health", "imported"],
};

/** One sleep, from a device's sleep periods or an imported sleep series. */
export type SleepPeriod = Readonly<{
  device: RecapDevice;
  /** The local day the sleep ends on, which is the day it counts for. */
  day: string;
  start: string;
  end: string;
}>;

export type PersonalRecapDay = Readonly<{
  day: RecapDay;
  /** The device each kind came from, or null when the kind has nothing that day. */
  sources: Readonly<Record<RecapKind, RecapDevice | null>>;
}>;

type MeasureKey = keyof typeof MEASURES;

const deviceOf = (row: DayObservation): RecapDevice | null => {
  if (!row.sourceId.startsWith("wearable:")) {
    return row.sourceId.startsWith("import") ? "imported" : null;
  }
  const name = row.sourceId.slice("wearable:".length);
  return RECAP_DEVICES.find((device) => device === name) ?? null;
};

const LOINC_KEYS = new Map<string, MeasureKey>(
  (Object.entries(MEASURES) as [MeasureKey, (typeof MEASURES)[MeasureKey]][]).flatMap(
    ([key, measure]) => (measure.code === null ? [] : [[measure.code, key]]),
  ),
);

const UNCODED_KEYS = new Map<string, MeasureKey>(
  (Object.entries(MEASURES) as [MeasureKey, (typeof MEASURES)[MeasureKey]][]).flatMap(
    ([key, measure]) => (measure.code === null ? [[measure.display, key]] : []),
  ),
);

/** What a row measures: a vendor alias first, then its LOINC code, then an uncoded name. */
const measureOf = (row: DayObservation): MeasureKey | undefined =>
  vendorMeasureKey(row.codeSystem, row.code) ??
  (row.code === null ? UNCODED_KEYS.get(row.label) : LOINC_KEYS.get(row.code));

const TO_MINUTES: Readonly<Record<string, number>> = { min: 1, h: 60, s: 1 / 60 };
const PER_MINUTE = new Set(["/min", "{beats}/min"]);
const STEP_UNITS = new Set(["{steps}", "{steps}/d", "steps"]);

/** The value in the unit the card shows, or null when the unit isn't one we read. */
const valueIn = (key: MeasureKey, row: DayObservation): number | null => {
  if (key === "sleepDuration") {
    const factor = TO_MINUTES[row.unit];
    return factor === undefined ? null : Math.round(row.value * factor);
  }
  if (key === "restingHeartRate") return PER_MINUTE.has(row.unit) ? row.value : null;
  if (key === "hrvRmssd") return row.unit === "ms" ? row.value : null;
  if (key === "steps" || key === "stepsPerDay") {
    return STEP_UNITS.has(row.unit) ? row.value : null;
  }
  return null;
};

type Found = Readonly<{ device: RecapDevice; value: number }>;

/**
 * The first device in `order` with a value for `key`. Within one device a
 * later reading replaces an earlier one (a resynced night), never averaged.
 */
const pick = (
  rows: readonly DayObservation[],
  key: MeasureKey,
  order: readonly RecapDevice[],
): Found | null => {
  const latest = new Map<RecapDevice, DayObservation>();
  rows.forEach((row) => {
    const device = deviceOf(row);
    if (device === null || measureOf(row) !== key || valueIn(key, row) === null) return;
    const held = latest.get(device);
    if (held === undefined || row.at >= held.at) latest.set(device, row);
  });
  const device = order.find((one) => latest.has(one));
  const row = device === undefined ? undefined : latest.get(device);
  return device === undefined || row === undefined
    ? null
    : { device, value: valueIn(key, row) ?? 0 };
};

/** A day's steps from one device: its daily total, or the sum of its intervals. */
const stepsFrom = (
  rows: readonly DayObservation[],
  device: RecapDevice,
): number | null => {
  const own = rows.filter((row) => deviceOf(row) === device);
  const total = pick(own, "stepsPerDay", [device]);
  if (total !== null) return Math.round(total.value);
  const intervals = own.filter(
    (row) => measureOf(row) === "steps" && valueIn("steps", row) !== null,
  );
  return intervals.length === 0
    ? null
    : Math.round(intervals.reduce((sum, row) => sum + row.value, 0));
};

const steps = (rows: readonly DayObservation[]): Found | null =>
  RECAP_PRIMARY.activity.reduce<Found | null>((found, device) => {
    if (found !== null) return found;
    const value = stepsFrom(rows, device);
    return value === null ? null : { device, value };
  }, null);

const minutesOfDay = (instant: string, zone: string): number => {
  const [hours, minutes] = localClock(new Date(instant), zone)
    .time.split(":")
    .map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

/** The night's main sleep from the first device that has one: the longest period. */
const rhythm = (
  periods: readonly SleepPeriod[],
  zone: string,
): Readonly<{ device: RecapDevice; bedtime: number; wake: number }> | null => {
  const length = (period: SleepPeriod) =>
    Date.parse(period.end) - Date.parse(period.start);
  const device = RECAP_PRIMARY.rhythm.find((one) =>
    periods.some((period) => period.device === one && length(period) > 0),
  );
  if (device === undefined) return null;
  const main = periods
    .filter((period) => period.device === device && length(period) > 0)
    .reduce((longest, period) => (length(period) > length(longest) ? period : longest));
  return {
    device,
    bedtime: (minutesOfDay(main.start, zone) - 18 * 60 + 1440) % 1440,
    wake: minutesOfDay(main.end, zone),
  };
};

/**
 * One `RecapDay` per date in `dates`, in that order, from the person's own
 * observations and sleep periods. Dates with nothing give a row of nulls.
 */
export const personalRecapDays = (
  dates: readonly string[],
  observations: readonly DayObservation[],
  sleepPeriods: readonly SleepPeriod[],
  zone: string,
): readonly PersonalRecapDay[] =>
  dates.map((date) => {
    const rows = observations.filter((row) => row.day === date);
    const sleep = pick(rows, "sleepDuration", RECAP_PRIMARY.sleep);
    const night = rhythm(
      sleepPeriods.filter((period) => period.day === date),
      zone,
    );
    const resting = pick(rows, "restingHeartRate", RECAP_PRIMARY.heart);
    const hrv = pick(rows, "hrvRmssd", RECAP_PRIMARY.hrv);
    const walked = steps(rows);
    return {
      day: {
        date,
        sleepMinutes: sleep?.value ?? null,
        bedtime: night?.bedtime ?? null,
        wake: night?.wake ?? null,
        restingHr: resting === null ? null : Math.round(resting.value),
        hrvMs: hrv === null ? null : Math.round(hrv.value),
        steps: walked?.value ?? null,
        activeMinutes: null,
        glucoseInRange: null,
        walkKm: null,
        walkMinutes: null,
      },
      sources: {
        sleep: sleep?.device ?? null,
        rhythm: night?.device ?? null,
        heart: resting?.device ?? null,
        hrv: hrv?.device ?? null,
        activity: walked?.device ?? null,
      },
    };
  });
