/**
 * The names closest to a misspelled one: "brian" finds Brain, "kidny" finds
 * Kidney. For a question ("Did you mean …?"), never to open something unasked.
 */

/** A name as compared: its letters and digits only, so "small-intestine" is "Small intestine". */
const letters = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** How many slips are forgiven: none in a very short word, where any other word is close. */
const slipsAllowed = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

/**
 * Against one word of a longer name a short word must be exact: "nose" is not
 * the "node" of "Mesenteric lymph node".
 */
const wordSlipsAllowed = (length: number): number =>
  length < 5 ? 0 : slipsAllowed(length);

/** Nobody types a name this long; it bounds the work for an address made to be long. */
const LONGEST = 64;

/** More names than this at the same distance is no answer, so none is offered. */
const MOST_OFFERED = 3;

/**
 * How many slips turn one word into the other: a letter left out, added or
 * changed, or two neighbours swapped (optimal string alignment).
 */
export const slipsBetween = (from: string, to: string): number => {
  let before: number[] = [];
  let last = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let i = 1; i <= from.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= to.length; j += 1) {
      const same = from[i - 1] === to[j - 1];
      let slips = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && from[i - 1] === to[j - 2] && from[i - 2] === to[j - 1])
        slips = Math.min(slips, before[j - 2]! + 1);
      row.push(slips);
    }
    before = last;
    last = row;
  }
  return last[to.length]!;
};

/**
 * The names nearest to what was written, in the order given: every one at the
 * smallest number of slips, so "intestine" offers both the small and the large
 * one. A whole name counts before one word of a longer name. Empty when
 * nothing is close, or when too much is.
 */
export const nearestNames = (
  written: string,
  names: readonly string[],
): readonly string[] => {
  const asked = letters(written);
  if (asked.length === 0 || asked.length > LONGEST) return [];
  const allowed = slipsAllowed(asked.length);
  const near = [...new Set(names)].flatMap((name) => {
    const whole = slipsBetween(asked, letters(name));
    const words = name.split(/[^\p{L}\p{N}]+/u).map(letters);
    const word =
      words.length > 1
        ? Math.min(
            ...words.map((one) => (one.length < 4 ? Infinity : slipsBetween(asked, one))),
          )
        : Infinity;
    // Half a slip more: at the same distance, the whole name is the better answer.
    const away = Math.min(
      whole <= allowed ? whole : Infinity,
      word <= wordSlipsAllowed(asked.length) ? word + 0.5 : Infinity,
    );
    return away === Infinity ? [] : [{ name, away }];
  });
  const least = Math.min(...near.map((one) => one.away));
  const best = near.filter((one) => one.away === least).map((one) => one.name);
  return best.length > MOST_OFFERED ? [] : best;
};
