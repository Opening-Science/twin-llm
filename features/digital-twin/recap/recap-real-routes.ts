import type { RouteRecord } from "@/packages/personal-data/route-points";
import { localClock } from "@/packages/query-tools/replay/local-time";

import { RECAP_COPY } from "./recap-copy";
import type { RecapDay } from "./recap-demo";
import type { Recap } from "./recap-model";
import type { WalkRoute } from "./recap-route";

/**
 * A person's own walks from imported GPX files, for "Where you moved". Pure:
 * the page reads the routes, these place them on days and fill the walk
 * numbers. A route belongs to the day it started on in the person's time
 * zone, as every other Recap day is counted. A day keeps the distance and
 * time its wearable gave when it has them; a route only fills a day that had
 * none (#1034: nothing is made up, so no route means no trail).
 */

export type RouteDay = Readonly<{ km: number; minutes: number; route: WalkRoute }>;

const toWalk = (record: RouteRecord): WalkRoute =>
  record.points.map((point) => ({ lat: point.lat, lon: point.lon, at: point.at }));

/** Each day's walking from its routes: total km and minutes, and its longest route to draw. */
export const routesByDay = (
  routes: readonly RouteRecord[],
  timeZone: string,
): ReadonlyMap<string, RouteDay> => {
  const days = new Map<string, { km: number; minutes: number; longest: RouteRecord }>();
  for (const record of routes) {
    const day = localClock(record.startedAt, timeZone).day;
    const km = record.distanceM / 1000;
    const minutes = Math.max(
      0,
      (record.endedAt.getTime() - record.startedAt.getTime()) / 60_000,
    );
    const known = days.get(day);
    days.set(day, {
      km: (known?.km ?? 0) + km,
      minutes: (known?.minutes ?? 0) + minutes,
      longest:
        known === undefined || record.distanceM > known.longest.distanceM
          ? record
          : known.longest,
    });
  }
  return new Map(
    [...days].map(([day, value]) => [
      day,
      {
        km: Math.round(value.km * 100) / 100,
        minutes: Math.round(value.minutes),
        route: toWalk(value.longest),
      },
    ]),
  );
};

/**
 * A day with its route's distance and time when it had none. Applied before
 * the history is cut after its last reading, so a walk counts as a reading.
 */
export const withRouteWalk =
  (byDay: ReadonlyMap<string, RouteDay>) =>
  (day: RecapDay): RecapDay => {
    const walked = byDay.get(day.date);
    if (walked === undefined || day.walkKm !== null) return day;
    return { ...day, walkKm: walked.km, walkMinutes: walked.minutes };
  };

const DAY_MS = 86_400_000;

/**
 * The start times to read routes between for these local days (YYYY-MM-DD,
 * oldest first): a day either side, so every time zone's days are covered.
 */
export const routeWindow = (
  dates: readonly string[],
): Readonly<{ from: Date; to: Date }> | null => {
  const first = Date.parse(`${dates[0] ?? ""}T00:00:00Z`);
  const last = Date.parse(`${dates.at(-1) ?? ""}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  return { from: new Date(first - DAY_MS), to: new Date(last + 2 * DAY_MS) };
};

/** The route to draw for a walk day, or null when that day has none. */
export const routeOfDay =
  (byDay: ReadonlyMap<string, RouteDay>) =>
  (day: RecapDay): WalkRoute | null =>
    byDay.get(day.date)?.route ?? null;

/**
 * The trail card of a real person's walks: its receipt names the GPX files
 * as the source, and the routes stay out of saved and shared pictures until
 * they turn location in shares on (there is no such switch yet).
 */
export const asOwnRoutes = (recap: Recap, walker: "own" | "subject"): Recap => ({
  ...recap,
  cards: recap.cards.map((card) =>
    card.kind === "trail"
      ? {
          ...card,
          locationInShares: false,
          walker,
          receipt:
            card.receipt === null
              ? null
              : { ...card.receipt, source: RECAP_COPY.receipt.source.gpx },
        }
      : card,
  ),
});
