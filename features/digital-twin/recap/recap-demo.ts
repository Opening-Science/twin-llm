import { dayBefore } from "@/packages/query-tools/replay/local-time";

/**
 * Six months of made-up daily numbers for Twin Recap (#1018), ending on the
 * demo person's last replay day. Not a recording of anyone: deterministic
 * (the same call gives the same days), every value synthetic.
 *
 * The story it tells, so every card has something to say: sleep and HRV
 * drift up over the months, resting heart rate drifts down, steps climb from
 * the summer, a glucose sensor is worn for the last five weeks only, and a
 * few days have nothing synced (the ring off its charger).
 */

/**
 * One walk or run on foot with its distance and moving time, for the
 * Walking and running card. Never made up from steps or a day's distance:
 * only a recorded walk or run (a GPX track, a WHOOP workout with distance)
 * or, in synthetic mode, the demo person's.
 */
export type OnFoot = Readonly<{
  kind: "walk" | "run";
  km: number;
  minutes: number;
  source: "gpx" | "whoop" | "demo";
}>;

export type RecapDay = Readonly<{
  date: string;
  /** Minutes asleep the night before this day. */
  sleepMinutes: number | null;
  /** Lights out, minutes after 18:00 the evening before (300 = 23:00). */
  bedtime: number | null;
  /** Wake time, minutes after midnight. */
  wake: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  steps: number | null;
  activeMinutes: number | null;
  /** Share of the day sensor glucose sat in its usual range, 0 to 100. */
  glucoseInRange: number | null;
  /** Kilometres walked outdoors with location on, for the trail card. */
  walkKm: number | null;
  /** How long that walk took, in minutes. */
  walkMinutes: number | null;
  /** The day's recorded walks and runs on foot; absent or empty when it had none. */
  onFoot?: readonly OnFoot[];
}>;

export const RECAP_DEMO_LAST_DAY = "2026-10-29";
export const RECAP_DEMO_LENGTH = 183;

/** A small deterministic noise in [0, 1) per day and stream. */
const noise = (index: number, stream: number): number => {
  let x = (index + 1) * 374761393 + stream * 668265263;
  x = (x ^ (x >>> 13)) * 1274126177;
  x ^= x >>> 16;
  return ((x >>> 0) % 10000) / 10000;
};

const weekday = (date: string): number => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Days the ring was off its charger: nothing at all. */
const OFF = new Set([17, 18, 64, 101, 140, 175]);

const dayAt = (date: string, index: number): RecapDay => {
  if (OFF.has(index)) {
    return {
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
    };
  }
  const t = index / (RECAP_DEMO_LENGTH - 1);
  const weekend = [0, 6].includes(weekday(date));
  const n = (stream: number) => noise(index, stream) - 0.5;
  const sleepMinutes = Math.round(400 + 40 * t + 70 * n(1) + (weekend ? 25 : 0));
  const bedtime = Math.round(295 - 15 * t + 40 * n(2) + (weekend ? 45 : 0));
  const wake = Math.round(400 + 10 * n(3) + (weekend ? 50 : 0) + 20 * n(4));
  const walkDay = index % 3 === 1 || weekend;
  const steps = Math.round(6200 + 2600 * t + 2400 * n(5) + (walkDay ? 2200 : 0));
  const walkKm = walkDay ? Math.round((3 + 4 * noise(index, 10)) * 10) / 10 : null;
  // About 5 km an hour, a little faster or slower on the day.
  const walkMinutes = walkKm === null ? null : Math.round(walkKm * (11 + 2 * n(11)));
  // A run about twice a week, 4 to 8 km at 5:30 to 6:30 a kilometre.
  const runKm =
    index % 7 === 3 || index % 7 === 6
      ? Math.round((4 + 4 * noise(index, 12)) * 10) / 10
      : null;
  const runMinutes = runKm === null ? null : Math.round(runKm * (6 + n(13)));
  return {
    date,
    sleepMinutes,
    bedtime,
    wake,
    restingHr: Math.round(59 - 4.5 * t + 3 * n(6)),
    hrvMs: Math.round(51 + 9 * t + 8 * n(7)),
    steps,
    activeMinutes: Math.round(24 + 18 * t + 16 * n(8) + (walkDay ? 15 : 0)),
    glucoseInRange:
      index >= RECAP_DEMO_LENGTH - 35 ? Math.round(86 + 4 * t + 10 * n(9)) : null,
    walkKm,
    walkMinutes,
    onFoot: [
      ...(walkKm === null || walkMinutes === null
        ? []
        : [
            {
              kind: "walk" as const,
              km: walkKm,
              minutes: walkMinutes,
              source: "demo" as const,
            },
          ]),
      ...(runKm === null || runMinutes === null
        ? []
        : [
            {
              kind: "run" as const,
              km: runKm,
              minutes: runMinutes,
              source: "demo" as const,
            },
          ]),
    ],
  };
};

/** The synthetic person's six months, oldest first. */
export const recapDemoDays = (): readonly RecapDay[] => {
  const dates = Array.from({ length: RECAP_DEMO_LENGTH }).reduce<string[]>(
    (acc) => [dayBefore(acc[0] ?? RECAP_DEMO_LAST_DAY), ...acc],
    [],
  );
  // The reduce walks back from the day before the last; put the last day on.
  const all = [...dates.slice(1), RECAP_DEMO_LAST_DAY];
  return all.map((date, index) => dayAt(date, index));
};
