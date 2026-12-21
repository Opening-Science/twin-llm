import "server-only";

import {
  decodeRoutePoints,
  type RouteRecord,
} from "@/packages/personal-data/route-points";

import { database } from "./database";
import { openJson } from "./field-cipher";
import { cipherForUser } from "./field-cipher-runtime";

/**
 * The routes of imported GPX files (`personal_routes`), for Twin Recap's
 * "Where you moved" card only. No chat tool reads this table. Rows are
 * found by their plain start times and owner; only the rows in the period
 * are opened.
 */

const ROUTES = "personal_routes";
const SUBJECTS = "vitronic_subjects";

export type RouteSubject = Readonly<{ id: string; label: string }>;

/** The scan subjects a person may file routes under: every one but Self. */
export const listRouteSubjects = async (
  userId: string,
): Promise<readonly RouteSubject[]> => {
  const rows = await database().vitronicSubject.findMany({
    where: { userId, isSelf: false },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true },
  });
  if (rows.length === 0) return [];
  const cipher = await cipherForUser(userId);
  return rows.map((row) => ({
    id: row.id,
    label: cipher.openText(SUBJECTS, "label", row.id, row.label),
  }));
};

/** True when `subjectId` is one of this person's own scan subjects (not Self). */
export const ownsRouteSubject = async (
  userId: string,
  subjectId: string,
): Promise<boolean> =>
  (await database().vitronicSubject.count({
    where: { id: subjectId, userId, isSelf: false },
  })) > 0;

/**
 * Every route of one person (subject null) or one of their subjects that
 * started between `from` and `to`, opened. A row that does not open is left
 * out rather than shown wrong.
 */
export const readRoutes = async (
  userId: string,
  subjectId: string | null,
  from: Date,
  to: Date,
): Promise<readonly RouteRecord[]> => {
  const rows = await database().personalRoute.findMany({
    where: { userId, subjectId, startedAt: { gte: from, lt: to } },
    orderBy: { startedAt: "asc" },
    select: { id: true, startedAt: true, endedAt: true, distanceM: true, points: true },
  });
  if (rows.length === 0) return [];
  const cipher = await cipherForUser(userId);
  return rows.flatMap((row) => {
    try {
      const distanceM = Number(
        cipher.openText(ROUTES, "distance_m", row.id, row.distanceM),
      );
      const points = decodeRoutePoints(
        openJson(cipher, ROUTES, "points", row.id, row.points),
      );
      if (!Number.isFinite(distanceM) || points.length < 2) return [];
      return [{ startedAt: row.startedAt, endedAt: row.endedAt, distanceM, points }];
    } catch (error) {
      console.error("[personal-routes] a route did not open:", (error as Error).name);
      return [];
    }
  });
};
