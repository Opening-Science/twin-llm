import { type DayObservation } from "../charts/your-day-observations";

/** One sleep, a night or a nap, in milliseconds. */
export type Sleep = Readonly<{ night: boolean; from: number; to: number }>;

/** A reading with the sleep it belongs to, if any; one sleep's readings share the object. */
export type SleepReading = Readonly<{ row: DayObservation; sleep: Sleep | null }>;

/**
 * One source's readings of a day, with one sleep's figures at most: a day's
 * longest night, so a nap never hides it or fills in a figure it lacks. A day
 * with naps only keeps them. Readings that are not from a sleep all stay.
 *
 * Sleeps that overlap are one sleep that was corrected, maybe from a night to
 * a nap: a later sync can move its start over midnight, and the history then
 * keeps both. The one that ends later counts, else the one read last, which is
 * the newest. `readings` are in the order they were read.
 */
export const withMainSleep = (
  readings: readonly SleepReading[],
): readonly DayObservation[] => {
  const sleeps = [...new Set(readings.flatMap(({ sleep }) => sleep ?? []))];
  const current = sleeps.filter(
    (one, index) =>
      !sleeps.some(
        (other, place) =>
          one.from < other.to &&
          other.from < one.to &&
          (other.to > one.to || (other.to === one.to && place > index)),
      ),
  );
  const main = current
    .filter(({ night }) => night)
    .reduce<Sleep | null>((held, one) => {
      const longer = held === null ? 1 : one.to - one.from - (held.to - held.from);
      return longer > 0 || (longer === 0 && one.to >= held!.to) ? one : held;
    }, null);
  const kept = new Set(main === null ? current : [main]);
  return readings.flatMap(({ row, sleep }) =>
    sleep === null || kept.has(sleep) ? [row] : [],
  );
};
