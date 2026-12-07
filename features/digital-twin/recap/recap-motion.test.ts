import { describe, expect, test } from "bun:test";

import {
  easeInOut,
  FLIGHT,
  FLIGHT_SECONDS,
  flightPose,
  globePoint,
  LAND_RADIUS,
  discAround,
  PIN_SEARCH,
  pinSpot,
  countedText,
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
  const close = (a: readonly number[], b: readonly number[], digits = 9) =>
    a.forEach((value, index) => expect(value).toBeCloseTo(b[index]!, digits));

  test("lat 0, lon 0 on +X; north is +Y; 90° east on -Z", () => {
    close(globePoint(0, 0, 1), [1, 0, 0]);
    close(globePoint(90, 0, 1), [0, 1, 0]);
    close(globePoint(0, 90, 1), [0, 0, -1]);
    close(globePoint(0, -90, 1), [0, 0, 1]);
  });

  test("lands on Blender's own test pins (globe_v3.json)", () => {
    close(globePoint(52.37, 4.9, LAND_RADIUS), [0.30721, 0.39994, -0.02634], 5);
    close(globePoint(-23.55, -46.63, LAND_RADIUS), [0.3179, -0.20177, 0.33653], 5);
  });
});

describe("countedText", () => {
  test("starts every number at zero and ends exactly as written", () => {
    expect(countedText("7 hr 25 min", 0)).toBe("0 hr 0 min");
    expect(countedText("7 hr 25 min", 1)).toBe("7 hr 25 min");
    expect(countedText("8,123 steps", 1)).toBe("8,123 steps");
    expect(countedText("67.3 km", 0)).toBe("0.0 km");
  });

  test("keeps decimals and thousands commas on the way", () => {
    expect(countedText("12,400 steps", 0.5)).toMatch(/^\d{1,2},\d{3} steps$/);
    expect(countedText("67.3 km", 0.5)).toMatch(/^\d+\.\d km$/);
  });

  test("leaves words without numbers alone", () => {
    expect(countedText("Night owl", 0.3)).toBe("Night owl");
  });
});

describe("pinSpot", () => {
  const amsterdam = { lat: 52.36, lon: 4.87 };

  test("keeps the walk's centre when its disc is all land", () => {
    expect(pinSpot(amsterdam, 0.3, () => true)).toEqual(amsterdam);
  });

  test("moves inland to the nearest spot that is land all round", () => {
    // Sea west of 5.5°E: the pin moves east, no further than it must.
    const spot = pinSpot(amsterdam, 0.3, (point) => point.lon > 5.5);
    expect(spot.lon).toBeGreaterThan(5.5);
    const moved = Math.hypot(spot.lat - amsterdam.lat, spot.lon - amsterdam.lon);
    expect(moved).toBeLessThanOrEqual(PIN_SEARCH.rings.at(-1)! * 1.7 + 1e-9);
    discAround(spot, 0.3).forEach((point) => expect(point.lon).toBeGreaterThan(5.5));
  });

  test("stays on the walk when there is no land nearby", () => {
    expect(pinSpot(amsterdam, 0.3, () => false)).toEqual(amsterdam);
  });
});
