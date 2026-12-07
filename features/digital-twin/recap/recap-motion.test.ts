import { describe, expect, test } from "bun:test";

import {
  easeInOut,
  FLIGHT,
  FLIGHT_SECONDS,
  flightPose,
  globePoint,
} from "./recap-motion";

describe("flightPose", () => {
  test("holds on the whole globe, turns to the walk, then dives", () => {
    expect(flightPose(0)).toEqual({ turn: 0, zoom: 0 });
    const turning = flightPose(FLIGHT.hold + FLIGHT.turn / 2);
    expect(turning.turn).toBeCloseTo(0.5, 5);
    expect(turning.zoom).toBe(0);
    const diving = flightPose(FLIGHT.hold + FLIGHT.turn + FLIGHT.dive / 2);
    expect(diving.turn).toBe(1);
    expect(diving.zoom).toBeCloseTo(0.5, 5);
    expect(flightPose(FLIGHT_SECONDS + 1)).toEqual({ turn: 1, zoom: 1 });
  });

  test("easing stays inside 0 to 1", () => {
    expect(easeInOut(-2)).toBe(0);
    expect(easeInOut(3)).toBe(1);
  });
});

describe("globePoint", () => {
  const close = (a: readonly number[], b: readonly number[]) =>
    a.forEach((value, index) => expect(value).toBeCloseTo(b[index]!, 9));

  test("lat 0, lon 0 faces the camera; north is up; east is +x", () => {
    close(globePoint(0, 0, 1), [0, 0, 1]);
    close(globePoint(90, 0, 1), [0, 1, 0]);
    close(globePoint(0, 90, 1), [1, 0, 0]);
    close(globePoint(0, -90, 1), [-1, 0, 0]);
  });

  test("Amsterdam sits up and a little east on the facing side", () => {
    const [x, y, z] = globePoint(52.36, 4.87);
    expect(Math.hypot(x, y, z)).toBeCloseTo(0.5, 9);
    expect(y).toBeGreaterThan(0.39);
    expect(x).toBeGreaterThan(0);
    expect(z).toBeGreaterThan(0.3);
  });
});
