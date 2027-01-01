import { isNightSleep } from "@/infrastructure/night-sleep";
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
 * device. Active minutes come from WHOOP's workouts. Glucose and walks with
 * location have no source yet, so they stay null and their cards drop out.
 */

export const RECAP_DEVICES = ["Oura", "WHOOP", "Google Health", "imported"] as const;
export type RecapDevice = (typeof RECAP_DEVICES)[number];

export const RECAP_KINDS = ["sleep", "rhythm", "heart", "hrv", "activity"] as const;
export type RecapKind = (typeof RECAP_KINDS)[number];

/**
 * Which device wins, per card kind (Peter, 7 Dec): Oura for sleep and HRV,
 * WHOOP when there is no Oura activity. Bedtimes come from Oura sleep
 * periods, then an imported sleep series, then WHOOP's main sleeps; with
 * none of them, rhythm drops out.
 */
export const RECAP_PRIMARY: Readonly<Record<RecapKind, readonly RecapDevice[]>> = {
  sleep: ["Oura", "imported", "WHOOP", "Google Health"],
  rhythm: ["Oura", "imported", "WHOOP"],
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
  /** The device itself calls it a nap or a rest, or deleted it: never the night. */
  nap?: true;
}>;

/** One workout, counted for the local day it starts on. */
export type Workout = Readonly<{
  device: RecapDevice;
  day: string;
  minutes: number;
  /** The device's sport name, lower-cased ("running", "walking"); "workout" when it sent none. */
  sport: string;
  /** Distance in kilometres, or null when the device recorded none (WHOOP only has it with GPS). */
  km: number | null;
}>;

/**
 * A day's active minutes: the total length of WHOOP's workouts that day. A
 * day WHOOP recorded with no workout is 0, since the wearer was tracked and
 * did not train; a day WHOOP has nothing for stays empty, never guessed.
 */
const activeMinutes = (
  rows: readonly DayObservation[],
  workouts: readonly Workout[],
): Found | null => {
  const own = workouts.filter((workout) => workout.device === "WHOOP");
  const recorded = own.length > 0 || rows.some((row) => deviceOf(row) === "WHOOP");
  return recorded
    ? {
        device: "WHOOP",
        value: Math.round(own.reduce((sum, workout) => sum + workout.minutes, 0)),
      }
    : null;
};

export type PersonalRecapDay = Readonly<{
  day: RecapDay;
  /** The device each kind came from, or null when the kind has nothing that day. */
  sources: Readonly<Record<RecapKind, RecapDevice | null>>;
  /** The day's workouts, for cards that need more than active minutes (walks and runs). */
  workouts: readonly Workout[];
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

type Reading = Readonly<{ device: RecapDevice; row: DayObservation; value: number }>;

const WHOOP_SYSTEM = "http://opentwin.ch/fhir/CodeSystem/whoop";
/** LOINC "Heart rate.minimum": the lowest heart rate of an Oura night. */
const LOWEST_HEART_RATE = "103222-6";
const TIME_IN_BED = "103213-5";

/** Every row that reads as `key` in the card's unit, with the device it came from. */
const directReadings = (rows: readonly DayObservation[], key: MeasureKey): Reading[] =>
  rows.flatMap((row) => {
    const device = deviceOf(row);
    const value = device === null || measureOf(row) !== key ? null : valueIn(key, row);
    return device === null || value === null ? [] : [{ device, row, value }];
  });

/**
 * Oura sends no daily resting heart rate. Its app shows the night's lowest
 * heart rate as resting, so the Recap does the same, for Oura only; the
 * main night's reading is used, never a nap's.
 */
const ouraResting = (rows: readonly DayObservation[]): Reading[] =>
  rows.flatMap((row) =>
    deviceOf(row) === "Oura" && row.code === LOWEST_HEART_RATE && PER_MINUTE.has(row.unit)
      ? [{ device: "Oura" as const, row, value: row.value }]
      : [],
  );

/**
 * WHOOP sends a sleep's time in bed and its efficiency (time asleep as a
 * share of time in bed), not the time asleep, so it is worked out per sleep
 * from those two readings of the same sleep. A sleep missing either stays empty.
 */
const whoopAsleep = (rows: readonly DayObservation[]): Reading[] => {
  const own = rows.filter((row) => deviceOf(row) === "WHOOP");
  return own.flatMap((bed) => {
    if (bed.code !== TIME_IN_BED || bed.unit !== "min") return [];
    const efficiency = own.find(
      (row) =>
        row.codeSystem === WHOOP_SYSTEM &&
        row.code === "sleep-efficiency" &&
        row.unit === "%" &&
        row.at === bed.at,
    );
    return efficiency === undefined
      ? []
      : [
          {
            device: "WHOOP" as const,
            row: bed,
            value: Math.round((bed.value * efficiency.value) / 100),
          },
        ];
  });
};

const readings = (rows: readonly DayObservation[], key: MeasureKey): Reading[] => [
  ...directReadings(rows, key),
  ...(key === "restingHeartRate" ? ouraResting(rows) : []),
  ...(key === "sleepDuration" ? whoopAsleep(rows) : []),
];

const span = (period: SleepPeriod) => Date.parse(period.end) - Date.parse(period.start);

const minutesOfDay = (instant: string | number, zone: string): number => {
  const [hours, minutes] = localClock(new Date(instant), zone)
    .time.split(":")
    .map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

/**
 * The dashboard's rule for a night. A period is measured by its time in bed, and
 * the dashboard's Oura summary by time asleep, so close to three hours the two
 * can still differ.
 */
const isNight = (period: SleepPeriod, zone: string): boolean =>
  period.nap !== true &&
  isNightSleep({
    minutes: span(period) / 60_000,
    startsAt: minutesOfDay(period.start, zone),
  });

/**
 * The same for a sleep reading with no period to go by. An imported day's total
 * is taken as it is. WHOOP dates a sleep at its start, the others at its end.
 */
const readsAsNight = ({ device, row, value }: Reading, zone: string): boolean =>
  (device === "imported" && row.timing === "day") ||
  isNightSleep({
    minutes: value,
    startsAt: minutesOfDay(
      Date.parse(row.at) - (device === "WHOOP" ? 0 : value * 60_000),
      zone,
    ),
  });

/** Oura's readings of a sleep are dated within its last second. */
const STAMP_MS = 1_000;

/**
 * The day's readings without those of a nap. Every reading of a sleep carries
 * its period's end (WHOOP's its start), so a nap is known by that, even one
 * with no total sleep.
 */
const withoutNaps = (
  rows: readonly DayObservation[],
  periods: readonly SleepPeriod[],
  zone: string,
): readonly DayObservation[] => {
  const naps = periods.filter((period) => !isNight(period, zone));
  return rows.filter(
    (row) =>
      !naps.some(
        (nap) =>
          nap.device === deviceOf(row) &&
          Math.abs(
            Date.parse(nap.device === "WHOOP" ? nap.start : nap.end) - Date.parse(row.at),
          ) <= STAMP_MS,
      ),
  );
};

/** A device's main sleep that day: its longest night, the one `rhythm` shows. */
const mainPeriod = (
  periods: readonly SleepPeriod[],
  device: RecapDevice,
  zone: string,
): SleepPeriod | null =>
  periods
    .filter(
      (period) => period.device === device && span(period) > 0 && isNight(period, zone),
    )
    .reduce<SleepPeriod | null>(
      (longest, period) =>
        longest === null || span(period) > span(longest) ? period : longest,
      null,
    );

/**
 * One device's sleeps that day, by the time stamp their rows share: every
 * reading of a sleep period (its total sleep, its average HRV) carries the
 * period's end. `main` is the main sleep's stamp, `stamps` every sleep's.
 */
type Night = Readonly<{ main: string | null; stamps: ReadonlySet<string> }>;

const NO_NIGHT: Night = { main: null, stamps: new Set() };

/**
 * The main sleep is the sleep reading inside the device's main period, or,
 * with no periods, its longest night. A nap or the second half of a broken
 * night never stands in for the night, and a day with only a nap has none.
 */
const nightOf = (
  sleeps: readonly Reading[],
  device: RecapDevice,
  periods: readonly SleepPeriod[],
  zone: string,
): Night => {
  const own = sleeps.filter((one) => one.device === device);
  const period = mainPeriod(periods, device, zone);
  const onlyNaps = period === null && periods.some((one) => one.device === device);
  const nights = onlyNaps ? [] : own.filter((one) => readsAsNight(one, zone));
  const inside =
    period === null
      ? []
      : own.filter(({ row }) => {
          const at = Date.parse(row.at);
          return at >= Date.parse(period.start) && at <= Date.parse(period.end);
        });
  const main = (inside.length > 0 ? inside : nights).reduce<Reading | null>(
    (longest, one) => (longest === null || one.value > longest.value ? one : longest),
    null,
  );
  return { main: main?.row.at ?? null, stamps: new Set(own.map(({ row }) => row.at)) };
};

/**
 * One device's reading, chosen by what it is rather than when it arrived:
 * the main sleep's own reading first, then a whole-day summary (Google's
 * daily HRV average) over single samples. A reading from another sleep that
 * day, such as a nap, is never used. Only between equals does the later
 * reading win, as a resynced value should.
 */
const choose = (candidates: readonly Reading[], night: Night): Reading | null => {
  const rank = ({ row }: Reading) =>
    row.at === night.main ? 0 : row.timing === "day" ? 1 : 2;
  return candidates
    .filter(({ row }) => row.at === night.main || !night.stamps.has(row.at))
    .reduce<Reading | null>(
      (best, one) =>
        best === null ||
        rank(one) < rank(best) ||
        (rank(one) === rank(best) && one.row.at >= best.row.at)
          ? one
          : best,
      null,
    );
};

/** The first device in `order` with a reading for `key`, never averaged across devices. */
const pick = (
  rows: readonly DayObservation[],
  key: MeasureKey,
  order: readonly RecapDevice[],
  nights: (device: RecapDevice) => Night,
): Found | null => {
  const all = readings(rows, key);
  return order.reduce<Found | null>((found, device) => {
    if (found !== null) return found;
    const chosen = choose(
      all.filter((one) => one.device === device),
      nights(device),
    );
    return chosen === null ? null : { device, value: chosen.value };
  }, null);
};

const intervalEnd = (row: DayObservation) =>
  Date.parse(row.at) + row.interval_min * 60_000;

/**
 * A day's steps from one device: its daily total, or else the sum of its
 * step intervals, leaving out any interval that overlaps one already
 * counted. Session summaries (Google attaches a step count to each exercise)
 * and timestamped samples (imported exports) are not intervals and are never
 * added: with no daily total they leave steps empty rather than count a walk
 * twice.
 */
const stepsFrom = (
  rows: readonly DayObservation[],
  device: RecapDevice,
): number | null => {
  const own = rows.filter((row) => deviceOf(row) === device);
  const total = choose(readings(own, "stepsPerDay"), NO_NIGHT);
  if (total !== null) return Math.round(total.value);
  const counted = readings(own, "steps")
    .filter(({ row }) => row.timing === "interval" && row.interval_min > 0)
    .sort((a, b) => a.row.at.localeCompare(b.row.at))
    .reduce<Readonly<{ sum: number; until: number; any: boolean }>>(
      (tally, { row, value }) =>
        Date.parse(row.at) < tally.until
          ? tally
          : { sum: tally.sum + value, until: intervalEnd(row), any: true },
      { sum: 0, until: Number.NEGATIVE_INFINITY, any: false },
    );
  return counted.any ? Math.round(counted.sum) : null;
};

const steps = (rows: readonly DayObservation[]): Found | null =>
  RECAP_PRIMARY.activity.reduce<Found | null>((found, device) => {
    if (found !== null) return found;
    const value = stepsFrom(rows, device);
    return value === null ? null : { device, value };
  }, null);

type Rhythm = Readonly<{ device: RecapDevice; bedtime: number; wake: number }>;

/** The night's main sleep from the first device that has one: the longest night. */
const rhythm = (periods: readonly SleepPeriod[], zone: string): Rhythm | null =>
  RECAP_PRIMARY.rhythm.reduce<Rhythm | null>((found, device) => {
    if (found !== null) return found;
    const main = mainPeriod(periods, device, zone);
    return main === null
      ? null
      : {
          device,
          bedtime: (minutesOfDay(main.start, zone) - 18 * 60 + 1440) % 1440,
          wake: minutesOfDay(main.end, zone),
        };
  }, null);

/**
 * One `RecapDay` per date in `dates`, in that order, from the person's own
 * observations, sleep periods and workouts. Dates with nothing give a row of
 * nulls.
 */
export const personalRecapDays = (
  dates: readonly string[],
  observations: readonly DayObservation[],
  sleepPeriods: readonly SleepPeriod[],
  zone: string,
  workouts: readonly Workout[] = [],
): readonly PersonalRecapDay[] =>
  dates.map((date) => {
    const rows = observations.filter((row) => row.day === date);
    const periods = sleepPeriods.filter((period) => period.day === date);
    const dayWorkouts = workouts.filter((workout) => workout.day === date);
    const active = activeMinutes(rows, dayWorkouts);
    const nightRows = withoutNaps(rows, periods, zone);
    const sleeps = readings(nightRows, "sleepDuration");
    const nights = (device: RecapDevice) => nightOf(sleeps, device, periods, zone);
    const sleep = pick(nightRows, "sleepDuration", RECAP_PRIMARY.sleep, nights);
    const night = rhythm(periods, zone);
    const resting = pick(nightRows, "restingHeartRate", RECAP_PRIMARY.heart, nights);
    const hrv = pick(nightRows, "hrvRmssd", RECAP_PRIMARY.hrv, nights);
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
        activeMinutes: active?.value ?? null,
        glucoseInRange: null,
        walkKm: null,
        walkMinutes: null,
      },
      sources: {
        sleep: sleep?.device ?? null,
        rhythm: night?.device ?? null,
        heart: resting?.device ?? null,
        hrv: hrv?.device ?? null,
        activity: walked?.device ?? active?.device ?? null,
      },
      workouts: dayWorkouts,
    };
  });
