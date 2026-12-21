import { describe, expect, test } from "bun:test";

import type { RouteRecord } from "@/packages/personal-data/route-points";

import type { RecapDay } from "./recap-demo";
import { buildRecap } from "./recap-model";
import {
  asOwnRoutes,
  routeOfDay,
  routesByDay,
  routeWindow,
  withRouteWalk,
} from "./recap-real-routes";
import { shareRoute } from "./recap-route";

/** Made-up days and walks only: nobody's recording. */
const empty = (date: string): RecapDay => ({
  date,
  sleepMinutes: null,
  bedtime: null,
  wake: null,
  restingHr: null,
  hrvMs: null,
  steps: null,
  activeMinutes: null,
  glucoseInRange: null,
  walkKm: null,
  walkMinutes: null,
});

/** A straight walk north of `metres`, one point a second-ish, starting at `start`. */
const walk = (start: string, metres: number, minutes: number): RouteRecord => {
  const steps = 20;
  return {
    startedAt: new Date(start),
    endedAt: new Date(Date.parse(start) + minutes * 60_000),
    distanceM: metres,
    points: Array.from({ length: steps + 1 }, (_, index) => ({
      lat: 47 + ((metres / 111_195) * index) / steps,
      lon: 8,
      at: Math.round(((minutes * 60) / steps) * index),
    })),
  };
};

describe("imported routes on Recap days", () => {
  test("a route belongs to the day it started on in the person's zone", () => {
    // 23:30 UTC on 27 October is 00:30 on the 28th in Zurich, 19:30 on the 27th in New York.
    const late = walk("2026-10-27T23:30:00Z", 2_000, 25);
    expect([...routesByDay([late], "Europe/Zurich").keys()]).toEqual(["2026-10-28"]);
    expect([...routesByDay([late], "America/New_York").keys()]).toEqual(["2026-10-27"]);
  });

  test("a day's walks add up, and its longest one is the route drawn", () => {
    const byDay = routesByDay(
      [walk("2026-10-27T07:00:00Z", 1_500, 20), walk("2026-10-27T17:00:00Z", 3_250, 40)],
      "Europe/Zurich",
    );
    const day = byDay.get("2026-10-27");
    expect([day?.km, day?.minutes]).toEqual([4.75, 60]);
    expect(day?.route.at(-1)?.lat).toBeCloseTo(47 + 3_250 / 111_195, 6);
  });

  test("a route fills a day without a walk; a wearable's own distance stays", () => {
    const byDay = routesByDay([walk("2026-10-27T07:00:00Z", 2_400, 30)], "Europe/Zurich");
    const fill = withRouteWalk(byDay);
    expect(fill(empty("2026-10-27"))).toMatchObject({ walkKm: 2.4, walkMinutes: 30 });
    const worn = { ...empty("2026-10-27"), walkKm: 3.1, walkMinutes: 41 };
    expect(fill(worn)).toBe(worn);
    expect(fill(empty("2026-10-28")).walkKm).toBeNull();
  });

  test("no route, no trail card: nothing is made up (#1034)", () => {
    const days = Array.from({ length: 30 }, (_, index) =>
      empty(`2026-10-${String(index + 1).padStart(2, "0")}`),
    );
    const byDay = routesByDay([], "Europe/Zurich");
    const recap = buildRecap(
      days.map(withRouteWalk(byDay)),
      "30d",
      undefined,
      routeOfDay(byDay),
    );
    expect(recap.cards.some((card) => card.kind === "trail")).toBe(false);
  });

  test("with a route the trail card draws it, and keeps it out of shares", () => {
    const days = Array.from({ length: 30 }, (_, index) =>
      empty(`2026-10-${String(index + 1).padStart(2, "0")}`),
    );
    const byDay = routesByDay([walk("2026-10-27T07:00:00Z", 2_400, 30)], "Europe/Zurich");
    const recap = asOwnRoutes(
      buildRecap(days.map(withRouteWalk(byDay)), "30d", undefined, routeOfDay(byDay)),
      "own",
    );
    const trail = recap.cards.find((card) => card.kind === "trail");
    if (trail?.kind !== "trail") throw new Error("expected a trail card");
    expect(trail.km).toBe(2.4);
    expect(trail.route).toHaveLength(21);
    expect(trail.locationInShares).toBe(false);
    expect(trail.receipt?.source).toBe("Your imported GPX walks");
    expect(trail.walker).toBe("own");
    expect(shareRoute(trail.route, trail.locationInShares)).toBeNull();
  });

  test("routes are read from a day before the first date to a day after the last", () => {
    expect(routeWindow(["2026-10-01", "2026-10-02", "2026-10-03"])).toEqual({
      from: new Date("2026-09-30T00:00:00Z"),
      to: new Date("2026-10-05T00:00:00Z"),
    });
    expect(routeWindow([])).toBeNull();
  });
});
