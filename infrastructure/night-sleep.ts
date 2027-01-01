/**
 * Whether a sleep is a night or a nap, for every reader the same, and the same
 * as in the phone apps. A sleep of three hours or more is a night whenever it
 * starts, because some people work at night. A shorter one is a night only when
 * it starts outside 9:00 to 20:00; without a start time it isn't called one.
 * Pure.
 */
const NIGHT_MINUTES = 3 * 60;
const DAY_STARTS = 9 * 60;
const DAY_ENDS = 20 * 60;

export const isNightSleep = (
  sleep: Readonly<{
    /** How long it lasted, in minutes. */
    minutes: number | null;
    /** When it started, in minutes after local midnight. */
    startsAt: number | null;
  }>,
): boolean =>
  (sleep.minutes ?? 0) >= NIGHT_MINUTES ||
  (sleep.startsAt !== null &&
    (sleep.startsAt < DAY_STARTS || sleep.startsAt >= DAY_ENDS));

/** Minutes after midnight on the clock the sleeper saw: Oura writes local time with its offset. */
const clockMinutes = (iso: unknown): number | null => {
  const time = typeof iso === "string" ? /T(\d{2}):(\d{2})/.exec(iso) : null;
  return time ? Number(time[1]) * 60 + Number(time[2]) : null;
};

/** Oura's names for what it knows is no night: a nap, a rest the wearer turned down, a deleted one. */
export const NEVER_A_NIGHT: ReadonlySet<unknown> = new Set([
  "late_nap",
  "rest",
  "deleted",
]);

/** The same for one of Oura's sleep documents, where its own type goes first. */
export const isOuraNight = (
  document: Readonly<{
    type?: unknown;
    total_sleep_duration?: unknown;
    bedtime_start?: unknown;
  }>,
): boolean => {
  if (document.type === "long_sleep") return true;
  if (NEVER_A_NIGHT.has(document.type)) return false;
  const seconds = document.total_sleep_duration;
  return isNightSleep({
    minutes: typeof seconds === "number" ? seconds / 60 : null,
    startsAt: clockMinutes(document.bedtime_start),
  });
};
