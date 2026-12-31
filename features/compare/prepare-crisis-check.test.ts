import { describe, expect, test } from "bun:test";

import { prepareCrisisCheck, STEP_PAUSE_MS } from "./prepare-crisis-check";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("preparing the crisis check", () => {
  test("takes one step at a time, and all of them", async () => {
    const done: number[] = [];
    prepareCrisisCheck([1, 2, 3].map((step) => () => done.push(step)));
    expect(done).toEqual([]);
    await pause(STEP_PAUSE_MS * 8);
    expect(done).toEqual([1, 2, 3]);
  });

  test("stops when the page is left", async () => {
    const done: number[] = [];
    const stop = prepareCrisisCheck([() => done.push(1)]);
    stop();
    await pause(STEP_PAUSE_MS * 3);
    expect(done).toEqual([]);
  });
});
