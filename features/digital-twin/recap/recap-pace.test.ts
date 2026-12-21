import { describe, expect, test } from "bun:test";

import type { RouteRecord } from "@/packages/personal-data/route-points";

import { OWN_RECAP, type RecapViewer } from "./recap-copy";
import { type OnFoot, type RecapDay, recapDemoDays } from "./recap-demo";
import { buildRecap, savedOf } from "./recap-model";
import { kindOfPace, onFootByDay, onFootOfRoute, withOnFoot } from "./recap-pace";
import { personalHistory } from "./recap-personal-history";

/** A made-up straight track north from 47° N: `steps` points, `metres` apart, `seconds` apart. */
const track = (
  start: string,
  steps: number,
  metres: number,
  seconds: number,
  pauseAt: number | null = null,
): RouteRecord => {
  const degrees = metres / 111_195;
  const points = Array.from({ length: steps }, (_, index) => ({
    lat: 47 + degrees * index,
    lon: 8,
    // A ten-minute stop (no metres) before point `pauseAt`.
    at: index * seconds + (pauseAt !== null && index >= pauseAt ? 600 : 0),
  }));
  const startedAt = new Date(start);
  return {
    startedAt,
    endedAt: new Date(startedAt.getTime() + (points.at(-1)?.at ?? 0) * 1000),
    distanceM: metres * (steps - 1),
    points,
  };
};

const day = (date: string, onFoot: readonly OnFoot[] = []): RecapDay => ({
  date,
  sleepMinutes: null,
  bedtime: null,
  wake: null,
  restingHr: null,
  hrvMs: null,
  steps: 8000,
  activeMinutes: null,
  glucoseInRange: null,
  walkKm: null,
  walkMinutes: null,
  onFoot,
});

const ALEX: RecapViewer = { kind: "subject", name: "Alex" };

describe("walks and runs from GPX tracks", () => {
  test("pace splits walking from running, and leaves out what is not on foot", () => {
    expect(kindOfPace(1.5)).toBeNull();
    expect(kindOfPace(5)).toBe("walk");
    expect(kindOfPace(6.9)).toBe("walk");
    expect(kindOfPace(7)).toBe("run");
    expect(kindOfPace(20)).toBe("run");
    expect(kindOfPace(24)).toBeNull();
  });

  test("a track's speed is over its moving time, so a stop does not slow the walk", () => {
    // 1.4 m/s (about 5 km/h) for 2 km, with a ten-minute stop half way.
    const walk = onFootOfRoute(track("2026-10-01T08:00:00Z", 101, 20, 14.3, 50));
    expect(walk?.kind).toBe("walk");
    expect(walk!.km).toBeCloseTo(2, 1);
    expect(walk!.km / (walk!.minutes / 60)).toBeCloseTo(5.03, 1);
  });

  test("a run is a run, and a bike ride or a stand-still is neither", () => {
    expect(onFootOfRoute(track("2026-10-01T08:00:00Z", 101, 30, 10))?.kind).toBe("run");
    expect(onFootOfRoute(track("2026-10-01T08:00:00Z", 101, 70, 10))).toBeNull();
    expect(onFootOfRoute(track("2026-10-01T08:00:00Z", 10, 0, 10))).toBeNull();
  });

  test("tracks land on the day they started in the person's zone", () => {
    const byDay = onFootByDay(
      [
        track("2026-10-01T22:30:00Z", 101, 20, 14.3),
        track("2026-10-02T07:00:00Z", 101, 30, 10),
      ],
      "Europe/Zurich",
    );
    expect([...byDay.keys()]).toEqual(["2026-10-02"]);
    expect(byDay.get("2026-10-02")?.map((move) => move.kind)).toEqual(["walk", "run"]);
    const filled = withOnFoot(byDay)(day("2026-10-02"));
    expect(filled.onFoot).toHaveLength(2);
    expect(withOnFoot(byDay)(day("2026-10-03")).onFoot).toEqual([]);
  });

  test("no walks or runs is not a reading, so a history does not run on past its data", () => {
    const quiet = { ...day("2026-10-02"), steps: null };
    expect(
      personalHistory([{ day: day("2026-10-01") }, { day: quiet }] as never),
    ).toHaveLength(1);
  });
});

describe("the Walking and running card", () => {
  const walk = (km: number, minutes: number): OnFoot => ({
    kind: "walk",
    km,
    minutes,
    source: "gpx",
  });
  const run = (km: number, minutes: number): OnFoot => ({
    kind: "run",
    km,
    minutes,
    source: "gpx",
  });
  const week = (moves: readonly (readonly OnFoot[])[]) =>
    moves.map((onFoot, index) => day(`2026-10-0${String(index + 1)}`, onFoot));
  const paceOf = (days: readonly RecapDay[], viewer: RecapViewer = OWN_RECAP) =>
    buildRecap(days, "7d", undefined, undefined, undefined, viewer).cards.find(
      (card) => card.kind === "pace",
    );

  test("averages distance over time, so a long walk counts for more", () => {
    const card = paceOf(
      week([[walk(6, 72)], [walk(1, 20)], [run(5, 30)], [], [], [], []]),
    );
    if (card?.kind !== "pace") throw new Error("expected a pace card");
    expect(card.walk).toEqual({ kmh: 4.6, count: 2, km: 7 });
    expect(card.run).toEqual({ kmh: 10, count: 1, km: 5 });
    expect(card.clips).toEqual(["walk", "run"]);
    expect(card.sentence).toBe("You walked at 4.6 km/h and ran at 10.0 km/h on average.");
    expect(card.receipt?.source).toBe("Your imported GPX walks");
    expect(card.receipt?.coverage).toBe("2 walks and 1 run, over moving time");
    expect(card.timing).toBe("motion");
  });

  test("only walks: the body only walks, and the card says so", () => {
    const card = paceOf(week([[walk(5, 60)], [], [], [], [], [], []]));
    if (card?.kind !== "pace") throw new Error("expected a pace card");
    expect(card.run).toBeNull();
    expect(card.clips).toEqual(["walk"]);
    expect(card.sentence).toBe("You walked at 5.0 km/h on average.");
  });

  test("with no walks or runs there is no card, as for every other card", () => {
    expect(paceOf(week([[], [], [], [], [], [], []]))).toBeUndefined();
  });

  test("a subject's card names them on screen, and saves without the name", () => {
    const card = paceOf(week([[walk(5, 60)], [run(5, 30)], [], [], [], [], []]), ALEX);
    if (card?.kind !== "pace") throw new Error("expected a pace card");
    expect(card.sentence).toBe(
      "Alex walked at 5.0 km/h and ran at 10.0 km/h on average.",
    );
    expect(savedOf(card).share.line).toBe(
      "They walked at 5.0 km/h and ran at 10.0 km/h on average.",
    );
    expect(card.receipt?.source).toBe("Alex's imported GPX walks");
  });

  test("the synthetic person walks and runs, so the card shows in the demo", () => {
    for (const period of ["7d", "30d", "6m"] as const) {
      const card = buildRecap(recapDemoDays(), period).cards.find(
        (one) => one.kind === "pace",
      );
      if (card?.kind !== "pace") throw new Error(`expected a pace card for ${period}`);
      expect(card.walk!.kmh).toBeGreaterThan(4);
      expect(card.walk!.kmh).toBeLessThan(6);
      expect(card.run!.kmh).toBeGreaterThan(9);
      expect(card.run!.kmh).toBeLessThan(11.5);
      expect(card.receipt?.source).toBe("Synthetic walks and runs (demo)");
    }
  });
});
