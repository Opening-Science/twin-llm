import walks from "./zurich-street-walks.json";

import type { WalkRoute } from "./recap-route";

/**
 * Prototype: the demo walk on real Zürich streets (Hottingen), in place of
 * the made-up Vondelpark loop, so the offline street map has a walk that
 * follows its streets. Nobody walked these: scripts/make-zurich-street-walks.ts
 * joins waypoints by shortest paths over the local map's streets.
 *
 * Derived from OpenStreetMap data © OpenStreetMap contributors, ODbL.
 */

const SECONDS_PER_POINT = 6;
const EARTH_M = 6_371_008.8;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

type Point = readonly [number, number];

const metres = ([aLat, aLon]: Point, [bLat, bLon]: Point) => {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The street loop closest to `km`, one point every 6 seconds over `minutes`. */
export const demoStreetWalk = (km: number, minutes: number): WalkRoute => {
  const walk = walks.walks.reduce((best, candidate) =>
    Math.abs(candidate.km - km) < Math.abs(best.km - km) ? candidate : best,
  );
  const points = walk.points as unknown as readonly Point[];
  const sums = points.reduce<number[]>(
    (acc, point, index) => [
      ...acc,
      index === 0 ? 0 : acc[index - 1]! + metres(points[index - 1]!, point),
    ],
    [],
  );
  const total = sums.at(-1)!;
  const count = Math.max(8, Math.round((minutes * 60) / SECONDS_PER_POINT));
  return Array.from({ length: count + 1 }, (_, index) => {
    const along = (total * index) / count;
    const next = Math.min(
      points.length - 1,
      Math.max(
        1,
        sums.findIndex((sum) => sum >= along),
      ),
    );
    const a = points[next - 1]!;
    const b = points[next]!;
    const span = sums[next]! - sums[next - 1]!;
    const t = span === 0 ? 0 : (along - sums[next - 1]!) / span;
    return {
      lat: a[0] + (b[0] - a[0]) * t,
      lon: a[1] + (b[1] - a[1]) * t,
      at: Math.round((index * minutes * 60) / count),
    };
  });
};
