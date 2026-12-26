import { describe, expect, test } from "bun:test";

import {
  easeSweep,
  FADE_SECONDS,
  stepSweep,
  SWEEP_ORGANS_FROM,
  SWEEP_SECONDS,
  sweepShows,
  type SweepStepInput,
} from "./sweep-step";

const FRAME = 1 / 60;

const input = (over: Partial<SweepStepInput> = {}): SweepStepInput => ({
  progress: 0,
  ready: true,
  wanted: 0,
  delta: FRAME,
  reduced: false,
  arriving: false,
  arriveSwept: false,
  newBody: false,
  ...over,
});

/** Steps for `seconds`, returning every frame's progress. */
const run = (over: Partial<SweepStepInput>, seconds: number): number[] => {
  const out: number[] = [];
  let progress = over.progress ?? 0;
  for (let t = 0; t < seconds - 1e-9; t += FRAME) {
    // A new body or an arriving atlas is one frame's news.
    const first = out.length === 0;
    const news = first ? {} : { newBody: false, arriving: false };
    progress = stepSweep(input({ ...over, ...news, progress })).progress;
    out.push(progress);
  }
  return out;
};

describe("the Body ↔ Organs sweep (#985)", () => {
  test("Organs sweeps down over SWEEP_SECONDS", () => {
    const frames = run({ wanted: 3 }, SWEEP_SECONDS + 0.05);
    expect(frames[Math.round(SWEEP_SECONDS / 2 / FRAME) - 1]).toBeCloseTo(0.5, 1);
    expect(frames.at(-1)).toBe(1);
    expect(frames.every((p, i) => i === 0 || p >= frames[i - 1]!)).toBe(true);
  });

  test("Body reverses it: the line sweeps back up", () => {
    const frames = run({ progress: 1, wanted: 0 }, SWEEP_SECONDS + 0.05);
    expect(frames.every((p, i) => i === 0 || p <= frames[i - 1]!)).toBe(true);
    expect(frames.at(-1)).toBe(0);
  });

  test("a change of mind turns the line round where it is", () => {
    const { progress } = stepSweep(input({ progress: 0.5, wanted: 0 }));
    expect(progress).toBeCloseTo(0.5 - FRAME / SWEEP_SECONDS, 6);
  });

  test("the organs wait for the atlas; an atlas that goes sweeps back", () => {
    expect(stepSweep(input({ wanted: 3, ready: false })).progress).toBe(0);
    expect(
      stepSweep(input({ progress: 1, wanted: 3, ready: false })).progress,
    ).toBeLessThan(1);
    expect(stepSweep(input({ wanted: SWEEP_ORGANS_FROM - 0.1 })).progress).toBe(0);
  });

  test("an atlas arriving swept opens on the organs (Twin Recap's closing card)", () => {
    const step = stepSweep(input({ wanted: 3, arriving: true, arriveSwept: true }));
    expect(step.before).toBe(1);
    expect(step.progress).toBe(1);
  });

  test("a long frame slows the sweep rather than jumping", () => {
    expect(stepSweep(input({ wanted: 3, delta: 2 })).progress).toBeCloseTo(
      0.1 / SWEEP_SECONDS,
      6,
    );
  });
});

describe("a change of body (demo ↔ Vitronic scan, another sex)", () => {
  test("on the organs, the new body starts on its surface and sweeps down again", () => {
    const first = stepSweep(input({ progress: 1, wanted: 3, newBody: true }));
    expect(first.before).toBe(0);
    expect(first.progress).toBeCloseTo(FRAME / SWEEP_SECONDS, 6);
    const frames = run({ progress: 1, wanted: 3, newBody: true }, SWEEP_SECONDS + 0.05);
    expect(frames.at(-1)).toBe(1);
  });

  test("on the body, nothing sweeps", () => {
    expect(stepSweep(input({ newBody: true })).progress).toBe(0);
  });
});

describe("reduced motion", () => {
  test("cross-fades over FADE_SECONDS instead of sweeping", () => {
    const frames = run({ wanted: 3, reduced: true }, FADE_SECONDS + 0.05);
    expect(frames.at(-1)).toBe(1);
    expect(frames.length).toBeLessThan(SWEEP_SECONDS / FRAME);
  });

  test("a new body on the organs cross-fades in the same way", () => {
    const first = stepSweep(
      input({ progress: 1, wanted: 3, newBody: true, reduced: true }),
    );
    expect(first.progress).toBeCloseTo(FRAME / FADE_SECONDS, 6);
  });
});

test("the ease starts and ends still", () => {
  expect(easeSweep(0)).toBe(0);
  expect(easeSweep(1)).toBe(1);
  expect(easeSweep(0.5)).toBe(0.5);
});

describe("what the sweep draws, for the credits (#1283)", () => {
  const seen = (frames: readonly number[]) =>
    frames.map(sweepShows).filter((shows, i, all) => shows !== all[i - 1]);

  test("the body alone and the organs alone at the ends, both on the way, either way", () => {
    for (const reduced of [false, true]) {
      expect(seen([0, ...run({ wanted: 3, reduced }, 1.5)])).toEqual([
        "body",
        "both",
        "organs",
      ]);
      expect(seen([1, ...run({ progress: 1, wanted: 0, reduced }, 1.5)])).toEqual([
        "organs",
        "both",
        "body",
      ]);
    }
  });

  test("without a loaded atlas a beat still draws the body", () => {
    expect(seen(run({ wanted: 3, ready: false }, 1.5))).toEqual(["body"]);
  });
});
