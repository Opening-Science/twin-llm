import { describe, expect, test } from "bun:test";

import { stepSweep, sweepAtRest, SWEEP_SECONDS } from "../anatomy/sweep-step";
import { createCaptureWait } from "./recap-twin-capture";

const still = () => "data:image/png;base64,synthetic";

/** The closing card's sweep from the organs back up, frame by frame at `fps`. */
const sweepUp = (fps: number) => {
  let progress = 1;
  const rests: boolean[] = [];
  for (let frame = 0; frame < fps * 10; frame++) {
    const step = stepSweep({
      progress,
      ready: true,
      wanted: 0,
      delta: 1 / fps,
      reduced: false,
      arriving: false,
      arriveSwept: false,
      newBody: false,
    });
    rests.push(sweepAtRest(step.before, step.progress));
    progress = step.progress;
  }
  return { rests, firstRest: rests.indexOf(true), progress };
};

describe("when the sweep is at rest comes from the drawing, not a clock", () => {
  test("at 60 frames a second it rests once the sweep is done, not before", () => {
    const { rests, firstRest, progress } = sweepUp(60);
    expect(progress).toBe(0);
    expect(rests.slice(0, firstRest).every((rest) => !rest)).toBe(true);
    expect(firstRest / 60).toBeGreaterThanOrEqual(SWEEP_SECONDS);
  });

  test("a slow renderer (5 frames a second) sweeps for longer, and is waited for", () => {
    const { firstRest, progress } = sweepUp(5);
    expect(progress).toBe(0);
    // Each frame steps at most 0.1 s: 12 moving frames (2.4 s), then the first at rest.
    expect(firstRest).toBe(12);
    expect(firstRest / 5).toBe(SWEEP_SECONDS * 2);
  });
});

describe("Save waits for a twin at rest", () => {
  test("a twin at rest is saved at once, at either end", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: false });
    expect(await wait.next(10)).toBe(still);
  });

  test("a paused card draws no twin: nothing to wait for", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: null, moving: false });
    const started = Date.now();
    expect(await wait.next(1000)).toBeNull();
    expect(Date.now() - started).toBeLessThan(100);
  });

  test("Save in the middle of the sweep gets the twin once it rests", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: true });
    const saved = wait.next(1000);
    setTimeout(() => wait.set({ capture: still, moving: false }), 20);
    expect(await saved).toBe(still);
  });

  test("never hangs: a twin still moving in time saves the card without it", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: true });
    expect(await wait.next(20)).toBeNull();
    wait.set({ capture: still, moving: false });
    expect(await wait.next(10)).toBe(still);
  });
});
