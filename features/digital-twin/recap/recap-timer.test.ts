import { describe, expect, test } from "bun:test";

import { advance, AFTER_FLIGHT_MS, cardLength, isDue, progressOf } from "./recap-timer";

describe("the card timer", () => {
  test("a pause keeps the time on the card; playing again resumes from it", () => {
    let clock = { index: 2, elapsed: 0 };
    clock = advance(clock, 2, 3000, 1, true);
    clock = advance(clock, 2, 5000, 1, false);
    expect(clock.elapsed).toBe(3000);
    clock = advance(clock, 2, 1000, 1, true);
    expect(clock.elapsed).toBe(4000);
  });

  test("only a new card starts from zero", () => {
    expect(advance({ index: 2, elapsed: 4000 }, 3, 16, 1, true)).toEqual({
      index: 3,
      elapsed: 0,
    });
  });

  test("speed scales the time; the bar and the due point follow it", () => {
    const clock = advance({ index: 0, elapsed: 0 }, 0, 4000, 1.5, true);
    expect(clock.elapsed).toBe(6000);
    expect(progressOf(clock, 6000)).toBe(1);
    expect(isDue(clock, 6000)).toBe(true);
    expect(isDue(clock, 9000)).toBe(false);
  });

  test("the globe moves on a breath after the flight lands, its length only a cap", () => {
    expect(cardLength(14000, null)).toBe(14000);
    expect(cardLength(14000, 8200)).toBe(8200 + AFTER_FLIGHT_MS);
    expect(cardLength(14000, 13800)).toBe(14000);
  });
});
