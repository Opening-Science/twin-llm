import type { RouteRecord } from "@/packages/personal-data/route-points";
import { localClock } from "@/packages/query-tools/replay/local-time";

import type { OnFoot, RecapDay } from "./recap-demo";

/**
 * Walks and runs from imported GPX tracks, for the Walking and running card.
 * Pure. A track's speed is over its moving time: a stretch between two points
 * slower than MOVING_MS (a traffic light, a café) is left out of both the
 * distance and the time. About 2 m/s is where people change from walking to
 * running, so a track between WALK_KMH and RUN_KMH is a walk, up to
 * MAX_ON_FOOT_KMH a run; slower or faster is not on foot (or not moving) and
 * is left out, never guessed.
 */

export const MOVING_MS = 0.5;
export const WALK_KMH = 2;
export const RUN_KMH = 7;
export const MAX_ON_FOOT_KMH = 20;

const EARTH_M = 6_371_000;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const metresBetween = (
  a: Readonly<{ lat: number; lon: number }>,
  b: Readonly<{ lat: number; lon: number }>,
): number => {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Walk, run or neither, from an average speed in km/h. */
export const kindOfPace = (kmh: number): OnFoot["kind"] | null =>
  kmh >= WALK_KMH && kmh < RUN_KMH
    ? "walk"
    : kmh >= RUN_KMH && kmh <= MAX_ON_FOOT_KMH
      ? "run"
      : null;

/** A track as a walk or a run over its moving time, or null when it is neither. */
export const onFootOfRoute = (record: RouteRecord): OnFoot | null => {
  let metres = 0;
  let seconds = 0;
  for (let at = 1; at < record.points.length; at += 1) {
    const from = record.points[at - 1]!;
    const to = record.points[at]!;
    const dt = to.at - from.at;
    if (dt <= 0) continue;
    const step = metresBetween(from, to);
    if (step / dt < MOVING_MS) continue;
    metres += step;
    seconds += dt;
  }
  if (seconds <= 0) return null;
  const km = metres / 1000;
  const minutes = seconds / 60;
  const kind = kindOfPace(km / (minutes / 60));
  return kind === null
    ? null
    : {
        kind,
        km: Math.round(km * 100) / 100,
        minutes: Math.round(minutes * 10) / 10,
        source: "gpx",
      };
};

/** Each day's walks and runs from its tracks, on the day each started in the person's zone. */
export const onFootByDay = (
  routes: readonly RouteRecord[],
  timeZone: string,
): ReadonlyMap<string, readonly OnFoot[]> => {
  const days = new Map<string, OnFoot[]>();
  for (const record of routes) {
    const move = onFootOfRoute(record);
    if (move === null) continue;
    const day = localClock(record.startedAt, timeZone).day;
    days.set(day, [...(days.get(day) ?? []), move]);
  }
  return days;
};

/** A day with its tracks' walks and runs added to any it already had. */
export const withOnFoot =
  (byDay: ReadonlyMap<string, readonly OnFoot[]>) =>
  (day: RecapDay): RecapDay => {
    const more = byDay.get(day.date);
    return more === undefined
      ? day
      : { ...day, onFoot: [...(day.onFoot ?? []), ...more] };
  };
