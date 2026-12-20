import { describe, expect, test } from "bun:test";

import {
  easeSweep,
  FADE_SECONDS,
  stepSweep,
  SWEEP_ORGANS_FROM,
  stepVeil,
  SWEEP_SECONDS,
  sweepWanted,
  type SweepStepInput,
  VEIL_SECONDS,
  type VeilStepInput,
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

describe("the skin and bones veil over the organs (#1073)", () => {
  const veil = (over: Partial<VeilStepInput> = {}): number =>
    stepVeil({
      on: true,
      veilProgress: 0,
      sweepProgress: 1,
      ready: true,
      wanted: 3,
      delta: FRAME,
      newBody: false,
      ...over,
    });

  test("stays hidden while the sweep is still on its way down", () => {
    expect(veil({ sweepProgress: 0.5 })).toBe(0);
  });

  test("stays hidden when the viewer keeps organs only", () => {
    expect(veil({ on: false })).toBe(0);
    expect(veil({ on: false, veilProgress: 1 })).toBeLessThan(1);
  });

  test("fades in over VEIL_SECONDS once the organs are reached", () => {
    let progress = 0;
    let frames = 0;
    while (progress < 1 && frames < 1000) {
      progress = veil({ veilProgress: progress });
      frames += 1;
    }
    expect(frames * FRAME).toBeCloseTo(VEIL_SECONDS, 1);
  });

  test("fades out when the body is asked for, and holds the sweep on the organs meanwhile", () => {
    expect(veil({ veilProgress: 1, wanted: 0 })).toBeLessThan(1);
    expect(sweepWanted(0, 0.5)).toBe(SWEEP_ORGANS_FROM);
    expect(sweepWanted(0, 0)).toBe(0);
    expect(sweepWanted(3, 0.5)).toBe(3);
  });

  test("a new body starts without it", () => {
    expect(veil({ veilProgress: 1, newBody: true })).toBe(0);
  });
});
