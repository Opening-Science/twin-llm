import { describe, expect, test } from "bun:test";

import { recapDemoDays } from "./recap-demo";
import {
  DEMO_ROUTE_BOX,
  demoWalkRoute,
  fitRoute,
  metresBetween,
  PRIVACY_TRIM_M,
  routeCentre,
  routeMetres,
  runningMetres,
  shareRoute,
  trimEnds,
  type WalkRoute,
} from "./recap-route";

const walks = recapDemoDays().filter((day) => day.walkKm !== null);

describe("the made-up walk", () => {
  test("every demo walk stays on land, inside the small Amsterdam box", () => {
    walks.forEach((day) => {
      const route = demoWalkRoute(day.walkKm ?? 0, day.walkMinutes ?? 0);
      const outside = route.filter(
        (point) =>
          point.lat < DEMO_ROUTE_BOX.south ||
          point.lat > DEMO_ROUTE_BOX.north ||
          point.lon < DEMO_ROUTE_BOX.west ||
          point.lon > DEMO_ROUTE_BOX.east,
      );
      expect(outside).toEqual([]);
    });
  });

  test("its length and time are the walk's own", () => {
    walks.forEach((day) => {
      const route = demoWalkRoute(day.walkKm ?? 0, day.walkMinutes ?? 0);
      expect(Math.abs(routeMetres(route) / 1000 - (day.walkKm ?? 0))).toBeLessThan(0.01);
      expect(route.at(-1)?.at).toBe((day.walkMinutes ?? 0) * 60);
    });
  });

  test("it is a loop, one point every 5 to 10 seconds", () => {
    const route = demoWalkRoute(4.2, 50);
    expect(metresBetween(route[0]!, route.at(-1)!)).toBeLessThan(1);
    const gaps = route.slice(1).map((point, index) => point.at - route[index]!.at);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(10);
  });

  test("the same walk gives the same points", () => {
    expect(demoWalkRoute(3.4, 40)).toEqual(demoWalkRoute(3.4, 40));
  });

  test("its centre is the park's", () => {
    const centre = routeCentre(demoWalkRoute(4, 48));
    expect(centre.lat).toBeCloseTo(52.358, 2);
    expect(centre.lon).toBeCloseTo(4.8686, 2);
  });
});

describe("the privacy trim", () => {
  const route = demoWalkRoute(4, 48);

  test("cuts exactly the first and last 200 m", () => {
    const trimmed = trimEnds(route);
    const before = runningMetres(route);
    const total = before.at(-1)!;
    expect(routeMetres(trimmed)).toBeCloseTo(total - 2 * PRIVACY_TRIM_M, 0);
    expect(metresBetween(route[0]!, trimmed[0]!)).toBeGreaterThan(100);
    expect(metresBetween(route.at(-1)!, trimmed.at(-1)!)).toBeGreaterThan(100);
  });

  test("keeps no point from the cut ends", () => {
    const sums = runningMetres(route);
    const total = sums.at(-1)!;
    const cut = route.filter(
      (_, index) =>
        sums[index]! <= PRIVACY_TRIM_M || sums[index]! >= total - PRIVACY_TRIM_M,
    );
    const trimmed = trimEnds(route);
    expect(trimmed.slice(1, -1).filter((point) => cut.includes(point))).toEqual([]);
  });

  test("a walk of 400 m or less shares no route at all", () => {
    const short: WalkRoute = [
      { lat: 52.358, lon: 4.86, at: 0 },
      { lat: 52.358, lon: 4.8655, at: 300 },
    ];
    expect(trimEnds(short)).toEqual([]);
    expect(shareRoute(short, true)).toBeNull();
  });

  test("a share never draws the whole route, and none when location is kept out", () => {
    expect(shareRoute(route, true)).toEqual(trimEnds(route));
    expect(shareRoute(route, false)).toBeNull();
    expect(shareRoute(null, true)).toBeNull();
  });
});

describe("the flat route view", () => {
  test("fits the box with its padding, centred, north up", () => {
    const fitted = fitRoute(demoWalkRoute(5, 60), 320, 240, 16);
    const xs = fitted.points.map((point) => point.x);
    const ys = fitted.points.map((point) => point.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(15.99);
    expect(Math.max(...xs)).toBeLessThanOrEqual(304.01);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(15.99);
    expect(Math.max(...ys)).toBeLessThanOrEqual(224.01);
    // The oval is wider than tall, so it touches the sides and sits centred up and down.
    expect(Math.min(...xs)).toBeCloseTo(16, 0);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(120, 0);
  });

  test("keeps the ground's shape: a square walk stays square", () => {
    const north = 0.001;
    const east = north / Math.cos((52.358 * Math.PI) / 180);
    const square: WalkRoute = [
      { lat: 52.358, lon: 4.86, at: 0 },
      { lat: 52.358, lon: 4.86 + east, at: 1 },
      { lat: 52.358 + north, lon: 4.86 + east, at: 2 },
      { lat: 52.358 + north, lon: 4.86, at: 3 },
    ];
    const fitted = fitRoute(square, 200, 200, 0);
    const xs = fitted.points.map((point) => point.x);
    const ys = fitted.points.map((point) => point.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(
      Math.max(...ys) - Math.min(...ys),
      0,
    );
    // North is up: the later, more northern points sit higher.
    expect(fitted.points[2]!.y).toBeLessThan(fitted.points[1]!.y);
  });
});
