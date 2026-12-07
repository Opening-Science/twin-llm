import { describe, expect, test } from "bun:test";

import { beatScale, easeInOut, FLIGHT, FLIGHT_SECONDS, flightPose } from "./recap-motion";

describe("beatScale", () => {
  test("rests at 1 between beats and swells on the beat", () => {
    expect(beatScale(0.5, 60)).toBeCloseTo(1, 3);
    expect(beatScale(0.08, 60)).toBeGreaterThan(1.06);
  });

  test("beats faster at a faster rate: one cycle a second at 60, two at 120", () => {
    expect(beatScale(1.08, 60)).toBeCloseTo(beatScale(0.08, 60), 6);
    expect(beatScale(0.58, 120)).toBeCloseTo(beatScale(0.08, 120), 6);
  });
});

describe("flightPose", () => {
  test("holds on the whole globe, dives, walks the trail, then rises over it", () => {
    expect(flightPose(0)).toEqual({ zoom: 0, drawn: 0, rise: 0 });
    const walking = flightPose(FLIGHT.hold + FLIGHT.dive + FLIGHT.walk / 2);
    expect(walking.zoom).toBe(1);
    expect(walking.drawn).toBeCloseTo(0.5, 5);
    expect(walking.rise).toBe(0);
    expect(flightPose(FLIGHT_SECONDS + 1)).toEqual({ zoom: 1, drawn: 1, rise: 1 });
  });

  test("easing stays inside 0 to 1", () => {
    expect(easeInOut(-2)).toBe(0);
    expect(easeInOut(3)).toBe(1);
  });
});
