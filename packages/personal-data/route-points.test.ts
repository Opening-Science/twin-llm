import { describe, expect, test } from "bun:test";

import { decodeRoutePoints, encodeRoutePoints } from "./route-points";

describe("stored route points", () => {
  test("degrees to six places and seconds from the start, and back", () => {
    const stored = encodeRoutePoints([
      { lat: 47.123456789, lon: 8.987654321, at: new Date("2026-10-01T08:00:00Z") },
      { lat: 47.1235, lon: 8.9877, at: new Date("2026-10-01T08:00:14.6Z") },
    ]);
    expect(stored).toEqual([
      [47.123457, 8.987654, 0],
      [47.1235, 8.9877, 15],
    ]);
    expect(decodeRoutePoints(JSON.parse(JSON.stringify(stored)))).toEqual([
      { lat: 47.123457, lon: 8.987654, at: 0 },
      { lat: 47.1235, lon: 8.9877, at: 15 },
    ]);
  });

  test("one malformed point makes no route, never a wrong one", () => {
    expect(
      decodeRoutePoints([
        [1, 2, 0],
        [1, "2", 3],
      ]),
    ).toEqual([]);
    expect(decodeRoutePoints([[91, 2, 0]])).toEqual([]);
    expect(decodeRoutePoints({ points: [] })).toEqual([]);
    expect(decodeRoutePoints(null)).toEqual([]);
  });
});
