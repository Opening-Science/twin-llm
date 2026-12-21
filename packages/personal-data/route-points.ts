import type { RoutePointDraft } from "./types";

/**
 * A route's points as stored (sealed) in `personal_routes.points`: JSON
 * `[[lat, lon, seconds from start], ...]`, degrees to six places (about
 * 10 cm), seconds to one. Pure, so a malformed value is tested without a
 * database; it reads back as no route, never as a wrong one.
 */

export type StoredRoutePoint = Readonly<{ lat: number; lon: number; at: number }>;

const round = (value: number, places: number) => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

export const encodeRoutePoints = (points: readonly RoutePointDraft[]): number[][] => {
  const start = points[0]?.at.getTime() ?? 0;
  return points.map((point) => [
    round(point.lat, 6),
    round(point.lon, 6),
    Math.round((point.at.getTime() - start) / 1000),
  ]);
};

const isPoint = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every((part) => typeof part === "number" && Number.isFinite(part)) &&
  Math.abs(value[0] as number) <= 90 &&
  Math.abs(value[1] as number) <= 180 &&
  (value[2] as number) >= 0;

/** The stored points, or an empty list when any one of them is malformed. */
export const decodeRoutePoints = (json: unknown): readonly StoredRoutePoint[] => {
  if (!Array.isArray(json) || !json.every(isPoint)) return [];
  return json.map(([lat, lon, at]) => ({ lat, lon, at }));
};

/** One stored route, opened: when it ran, how far, and its points. */
export type RouteRecord = Readonly<{
  startedAt: Date;
  endedAt: Date;
  distanceM: number;
  points: readonly StoredRoutePoint[];
}>;
