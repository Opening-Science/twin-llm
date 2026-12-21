import { describe, expect, test } from "bun:test";

import {
  advance,
  AFTER_FLIGHT_MS,
  cardLength,
  flightCardLength,
  isDue,
  progressOf,
  heldForTwin,
  TWIN_WAIT_MS,
  twinStateOf,
  waitsForTwin,
} from "./recap-timer";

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

describe("the globe card without its flight (review, #1022)", () => {
  test("a still-only globe stays as long as a words card, not the 14 s cap", () => {
    expect(flightCardLength(14000, 6000, null, true)).toBe(6000);
  });

  test("a flying globe still moves on a breath after landing", () => {
    expect(flightCardLength(14000, 6000, 7000, false)).toBe(7000 + AFTER_FLIGHT_MS);
    expect(flightCardLength(14000, 6000, null, false)).toBe(14000);
  });
});

describe("a card that waits for its twin", () => {
  test("only the heart card waits for its organs", () => {
    expect(waitsForTwin("heart")).toBe(true);
    expect(waitsForTwin("activity")).toBe(false);
    expect(waitsForTwin("sleep")).toBe(false);
  });

  test("its timer is held while the organs load, and runs once they have drawn", () => {
    expect(heldForTwin("heart", "loading", false)).toBe(true);
    expect(heldForTwin("heart", "ready", false)).toBe(false);
  });

  test("a view that cannot load holds nothing, and the cap ends the wait", () => {
    expect(heldForTwin("heart", "unavailable", false)).toBe(false);
    expect(heldForTwin("heart", "loading", true)).toBe(false);
    expect(heldForTwin("activity", "loading", false)).toBe(false);
  });

  test("an atlas that failed to load holds nothing, like one that cannot load", () => {
    expect(twinStateOf("failed")).toBe("unavailable");
    expect(heldForTwin("heart", twinStateOf("failed"), false)).toBe(false);
    expect(twinStateOf("loading")).toBe("loading");
    expect(twinStateOf("ready")).toBe("ready");
  });

  test("the cap is longer than a cold atlas load but still a cap", () => {
    expect(TWIN_WAIT_MS).toBe(12_000);
  });
});
