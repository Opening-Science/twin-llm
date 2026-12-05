import { type SLEEP_STAGES } from "./items";

/**
 * Synthetic sleep for the demonstration days (#866): when each night starts
 * and ends, and its stages. Made up, not a recording of anyone. Seeded by
 * person and night alone, on a seed of its own, so it never moves the heart
 * rate, HRV or steps the other demo streams already pin.
 *
 * The shape follows the usual pattern of a night: cycles of about 90
 * minutes, more Deep in the first cycles and more REM in the last, and now
 * and then a short waking between cycles.
 */

type Stage = (typeof SLEEP_STAGES)[number];

export type StageSpan = Readonly<{ stage: Stage; from: number; to: number }>;

/** FNV-1a of the text, as a 32-bit seed. */
const seedOf = (text: string): number =>
  [...text].reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );

/** Mulberry32: a small seeded generator, the same numbers for the same seed. */
const generator = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const random = (subject: string, wakeDay: string): (() => number) =>
  generator(seedOf(`${subject}|${wakeDay}|sleep`));

/** A whole number of five-minute steps from `low` to `high`, both included. */
const fives = (next: () => number, low: number, high: number): number =>
  low + 5 * Math.floor(next() * ((high - low) / 5 + 1));

/**
 * How far the night ending on `wakeDay` moves from 22:45 to bed and 06:30
 * awake, in minutes: bedtime from 45 minutes early to 75 late, waking from
 * 40 minutes early to 30 late, so nights differ as real ones do.
 */
export const nightShift = (
  subject: string,
  wakeDay: string,
): Readonly<{ bed: number; wake: number }> => {
  const next = random(subject, wakeDay);
  return { bed: fives(next, -45, 75), wake: fives(next, -40, 30) };
};

/**
 * The stages of a night `length` minutes long, as minutes from falling
 * asleep. Each cycle runs Core, Deep, Core, REM; Deep shrinks and REM grows
 * through the night; a short waking may follow a cycle. The last cycle ends
 * on waking. `wakeAfter` names cycles that always end in a waking, for a
 * night whose times are fixed but whose sleep should still be broken.
 */
export const nightStages = (
  subject: string,
  wakeDay: string,
  length: number,
  wakeAfter: readonly number[] = [],
): readonly StageSpan[] => {
  const next = random(`${subject}|stages`, wakeDay);
  const spans: StageSpan[] = [];
  let at = 0;
  let cycle = 0;
  const push = (stage: Stage, minutes: number) => {
    const to = Math.min(length, at + Math.max(1, Math.round(minutes)));
    if (to > at) spans.push({ stage, from: at, to });
    at = to;
  };
  while (at < length) {
    const cycleLength = 85 + next() * 15;
    const deep = Math.max(0, (cycle === 0 ? 45 : 40 - cycle * 11) + next() * 10);
    const rem = Math.min(45, 8 + cycle * 9 + next() * 6);
    const core = Math.max(10, cycleLength - deep - rem);
    push("core", core * 0.6);
    if (deep >= 5) push("deep", deep);
    push("core", core * 0.4);
    push("rem", rem);
    // Wakings come between cycles, more often later in the night.
    const chance = next();
    if (at < length - 20 && (wakeAfter.includes(cycle) || chance < 0.25 + cycle * 0.1)) {
      push("awake", 3 + next() * 9);
    }
    cycle += 1;
  }
  return spans;
};
