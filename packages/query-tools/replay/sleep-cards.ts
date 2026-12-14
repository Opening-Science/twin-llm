import { BASELINE_MIN_NIGHTS, BASELINE_WINDOW_DAYS } from "./baseline";
import { isAvailable, type ReplayEvent } from "./items";
import { dayBefore, localClock } from "./local-time";
import { type ReplayDay } from "./replay-day";

/**
 * What the kit cards of Your 10-Days and Your Day show for one day (#866,
 * #984): the night that ended that morning, its stages and sleep score, the
 * day's heart rate hour by hour and its steps against the usual by that
 * hour. Pure: replay days in, numbers out, so a page sends numbers, not
 * readings.
 *
 * "Usual" is always the person's own: the median of the nights or days in
 * the 28 days before, once 7 are on record, as the nightly baseline does.
 * Anything missing stays null and the card says "No data"; nothing is
 * borrowed from another day.
 */

type Stage = "awake" | "rem" | "core" | "deep";

export type NightStages = Readonly<{
  /** Minutes from going to sleep. */
  spans: readonly Readonly<{ stage: Stage; start: number; end: number }>[];
  /** Going to sleep, as an instant: where the spans' minutes count from. */
  bedAt: string;
  bed: string;
  wake: string;
  /** Minutes asleep: the night less its wakings. */
  asleep: number;
  minutes: Readonly<Record<Stage, number>>;
  wakings: number;
}>;

export type ScorePart = Readonly<{
  label: "Duration" | "Bedtime" | "Interruptions";
  value: number;
  max: number;
  /** How the part was worked out, in words. */
  rule: string;
}>;

export type SleepScore = Readonly<{
  score: number;
  band: "High" | "Medium" | "Low";
  parts: readonly ScorePart[];
}>;

export type HourRange = Readonly<{ min: number; max: number }> | null;

export type StepsDay = Readonly<{
  /** Running total by hour, 0 to 24, as a share of the day. */
  today: readonly Readonly<{ at: number; value: number }>[];
  usual: readonly Readonly<{ at: number; value: number }>[] | null;
  total: number;
  /** The usual total by the time of the last reading. */
  usualByNow: number | null;
  /** Share of the day the readings reach: 1 for a whole day. */
  now: number;
}>;

export type DayCards = Readonly<{
  day: string;
  stages: NightStages | null;
  score: SleepScore | null;
  /** Why there is no score, when there is none. */
  scoreGap: string | null;
  hours: readonly HourRange[] | null;
  steps: StepsDay | null;
  stepsTotal: number | null;
}>;

const MINUTE = 60_000;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const nightOf = (day: ReplayDay | undefined): ReplayEvent | undefined =>
  day?.events.find((event) => event.id === "sleep-night-before");

const clock = (instant: string, zone: string): string =>
  localClock(new Date(instant), zone).time;

/** Bedtime as minutes after 18:00, so 23:30 and 00:15 compare the right way round. */
const bedMinutes = (instant: string, zone: string): number => {
  const [hours, minutes] = clock(instant, zone).split(":").map(Number);
  return ((((hours ?? 0) - 18 + 24) % 24) * 60 + (minutes ?? 0)) % 1440;
};

export const nightStages = (day: ReplayDay | undefined): NightStages | null => {
  const night = nightOf(day);
  if (day === undefined || night === undefined || night.stages === undefined) return null;
  const start = Date.parse(night.from);
  const spans = night.stages.map((span) => ({
    stage: span.stage,
    start: (Date.parse(span.from) - start) / MINUTE,
    end: (Date.parse(span.to) - start) / MINUTE,
  }));
  const minutes = (stage: Stage) =>
    spans
      .filter((span) => span.stage === stage)
      .reduce((sum, span) => sum + span.end - span.start, 0);
  const total = (Date.parse(night.to) - start) / MINUTE;
  return {
    spans,
    bedAt: night.from,
    bed: clock(night.from, day.time_zone),
    wake: clock(night.to, day.time_zone),
    asleep: total - minutes("awake"),
    minutes: {
      awake: minutes("awake"),
      rem: minutes("rem"),
      core: minutes("core"),
      deep: minutes("deep"),
    },
    wakings: spans.filter((span) => span.stage === "awake").length,
  };
};

/** The days in the 28 before `day` that `pick` finds something on. */
const window = <T>(
  history: readonly ReplayDay[],
  day: string,
  pick: (one: ReplayDay) => T | null,
): readonly T[] => {
  const from = Array.from({ length: BASELINE_WINDOW_DAYS }).reduce<string>(
    (current) => dayBefore(current),
    day,
  );
  return history
    .filter((one) => one.day >= from && one.day < day)
    .flatMap((one) => {
      const found = pick(one);
      return found === null ? [] : [found];
    });
};

const bandOf = (score: number): SleepScore["band"] =>
  score >= 85 ? "High" : score >= 70 ? "Medium" : "Low";

/**
 * The deck's sleep score (#866): Duration out of 50, Bedtime out of 30,
 * Interruptions out of 20, each against the person's own usual night.
 * Duration: full marks at the usual time asleep or more, one point less
 * for every 5 minutes short. Bedtime: full marks within 10 minutes of the
 * usual bedtime, one point less for every 2 minutes beyond. Interruptions:
 * full marks at the usual number of wakings or fewer, 5 points less for
 * each one more.
 */
export const sleepScore = (
  history: readonly ReplayDay[],
  day: string,
): Readonly<{ score: SleepScore | null; gap: string | null }> => {
  const today = history.find((one) => one.day === day);
  const stages = nightStages(today);
  const night = nightOf(today);
  if (today === undefined || stages === null || night === undefined) {
    return { score: null, gap: "No sleep recorded for this night." };
  }
  const usual = window(history, day, (one) => {
    const past = nightStages(one);
    const event = nightOf(one);
    return past === null || event === undefined
      ? null
      : {
          asleep: past.asleep,
          bed: bedMinutes(event.from, one.time_zone),
          wakings: past.wakings,
        };
  });
  if (usual.length < BASELINE_MIN_NIGHTS) {
    return {
      score: null,
      gap: `A score needs ${BASELINE_MIN_NIGHTS} nights in the ${BASELINE_WINDOW_DAYS} days before; ${usual.length} are on record.`,
    };
  }
  const usualAsleep = median(usual.map((one) => one.asleep));
  const usualBed = median(usual.map((one) => one.bed));
  const usualWakings = median(usual.map((one) => one.wakings));
  const late = Math.abs(bedMinutes(night.from, today.time_zone) - usualBed);
  const parts: readonly ScorePart[] = [
    {
      label: "Duration",
      max: 50,
      value: Math.max(0, 50 - Math.ceil(Math.max(0, usualAsleep - stages.asleep) / 5)),
      rule: `Time asleep against your usual ${Math.floor(usualAsleep / 60)} hr ${Math.round(usualAsleep % 60)} min: full marks at that or more, one point less for every 5 minutes short.`,
    },
    {
      label: "Bedtime",
      max: 30,
      value: Math.max(0, 30 - Math.floor(Math.max(0, late - 10) / 2)),
      rule: "Within 10 minutes of your usual bedtime for full marks, one point less for every 2 minutes beyond.",
    },
    {
      label: "Interruptions",
      max: 20,
      value: Math.max(0, 20 - 5 * Math.max(0, stages.wakings - Math.round(usualWakings))),
      rule: `Your usual ${Math.round(usualWakings)} wakings or fewer for full marks, 5 points less for each one more.`,
    },
  ];
  const score = parts.reduce((sum, part) => sum + part.value, 0);
  return { score: { score, band: bandOf(score), parts }, gap: null };
};

const minuteOfDay = (instant: string, zone: string): number => {
  const [hours, minutes] = clock(instant, zone).split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};

/**
 * The day's readings of a stream, bucketed by local hour in one pass: each
 * reading's wall-clock hour is worked out once, not once per hour (#1025).
 */
const byHour = (day: ReplayDay, stream: string): readonly (readonly number[])[] => {
  const hours: number[][] = Array.from({ length: 24 }, () => []);
  for (const reading of day.readings) {
    if (reading.stream !== stream || !isAvailable(reading) || reading.value === null) continue;
    hours[Math.floor(minuteOfDay(reading.at, day.time_zone) / 60)]?.push(reading.value);
  }
  return hours;
};

/** The day's heart rate, lowest to highest, hour by hour; null for an hour with none. */
export const hourRanges = (day: ReplayDay | undefined): readonly HourRange[] | null => {
  if (day === undefined) return null;
  const hours = byHour(day, "heart_rate");
  if (hours.every((values) => values.length === 0)) return null;
  return hours.map((values) =>
    values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values) },
  );
};

/**
 * Each day's running steps, worked out once per day object: the usual
 * window looks at the same past days for every day it is asked about.
 */
const RUNNING_STEPS = new WeakMap<ReplayDay, readonly number[] | null>();

/** The running total of steps at the end of each hour, or null with no steps. */
const hourlySteps = (day: ReplayDay | undefined): readonly number[] | null => {
  if (day === undefined) return null;
  const known = RUNNING_STEPS.get(day);
  if (known !== undefined) return known;
  const hours = byHour(day, "steps");
  const running = hours.every((values) => values.length === 0)
    ? null
    : hours
        .map((values) => values.reduce((sum, value) => sum + value, 0))
        .reduce<readonly number[]>(
          (totals, steps) => [...totals, (totals.at(-1) ?? 0) + steps],
          [],
        );
  RUNNING_STEPS.set(day, running);
  return running;
};

export const stepsDay = (history: readonly ReplayDay[], day: string): StepsDay | null => {
  const today = history.find((one) => one.day === day);
  const running = hourlySteps(today);
  if (today === undefined || running === null) return null;
  const last = today.readings
    .filter((reading) => reading.stream === "steps")
    .filter(isAvailable)
    .map((reading) => minuteOfDay(reading.at, today.time_zone))
    .reduce((latest, minute) => Math.max(latest, minute), 0);
  const lastHour = Math.min(23, Math.floor(last / 60));
  const past = window(history, day, (one) => hourlySteps(one));
  const usualRunning =
    past.length < BASELINE_MIN_NIGHTS
      ? null
      : Array.from({ length: 24 }, (_, hour) =>
          median(past.map((one) => one[hour] ?? 0)),
        );
  const toSamples = (totals: readonly number[]) => [
    { at: 0, value: 0 },
    ...totals.map((value, hour) => ({ at: (hour + 1) / 24, value })),
  ];
  return {
    today: toSamples(running.slice(0, lastHour + 1)),
    usual: usualRunning === null ? null : toSamples(usualRunning),
    total: running[lastHour] ?? 0,
    usualByNow: usualRunning === null ? null : Math.round(usualRunning[lastHour] ?? 0),
    now: (lastHour + 1) / 24,
  };
};

export const dayCards = (history: readonly ReplayDay[], day: string): DayCards => {
  const today = history.find((one) => one.day === day);
  const score = sleepScore(history, day);
  const steps = stepsDay(history, day);
  return {
    day,
    stages: nightStages(today),
    score: score.score,
    scoreGap: score.gap,
    hours: hourRanges(today),
    steps,
    stepsTotal: steps?.total ?? null,
  };
};
