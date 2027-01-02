import { type DayObservation } from "../charts/your-day-observations";

type Sleep = Readonly<{ night: boolean; from: number; to: number }>;

/**
 * One source's readings of a day, with one sleep's figures at most: a day's
 * longest night, so a nap never hides it or fills in a figure it lacks. A day
 * with naps only keeps them. Readings that are not from a sleep all stay.
 *
 * Nights that overlap are one sleep that was corrected: a later sync can move
 * its start over midnight, and the history then keeps both. The one that ends
 * later counts, else the one read last, which is the newest. `rows` are in the
 * order they were read.
 */
export const withMainSleep = (
  rows: readonly DayObservation[],
): readonly DayObservation[] => {
  // Rows of one sleep share the one `sleep` object.
  const sleeps = new Map<DayObservation["sleep"], Sleep>();
  for (const { sleep, at } of rows) {
    if (sleep?.night)
      sleeps.set(sleep, { ...sleep, from: Date.parse(sleep.start), to: Date.parse(at) });
  }
  const nights = [...sleeps];
  const current = nights.filter(
    ([, one], index) =>
      !nights.some(
        ([, other], place) =>
          one.from < other.to &&
          other.from < one.to &&
          (other.to > one.to || (other.to === one.to && place > index)),
      ),
  );
  if (current.length === 0) return rows;
  const [main] = current.reduce((held, one) => {
    const longer = one[1].to - one[1].from - (held[1].to - held[1].from);
    return longer > 0 || (longer === 0 && one[1].to >= held[1].to) ? one : held;
  });
  return rows.filter(({ sleep }) => sleep === undefined || sleep === main);
};
