import "server-only";

import {
  decodeRoutePoints,
  type RouteRecord,
} from "@/packages/personal-data/route-points";

import { append, type AppendInput } from "@/packages/audit/append";

import { database } from "./database";
import { type FieldCipher, openJson } from "./field-cipher";
import { cipherForUser, PersonalDataLockedError } from "./field-cipher-runtime";
import { personalReadEvent } from "./personal-read-audit";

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

type RouteRow = Readonly<{
  id: string;
  startedAt: Date;
  endedAt: Date;
  distanceM: string;
  points: string;
}>;

export type RouteReadDeps = Readonly<{
  findRows: (
    userId: string,
    subjectId: string | null,
    from: Date,
    to: Date,
  ) => Promise<readonly RouteRow[]>;
  cipherFor: (userId: string) => Promise<FieldCipher>;
  append: (input: AppendInput) => Promise<unknown>;
}>;

const openRow = (cipher: FieldCipher, row: RouteRow): RouteRecord | null => {
  const distanceM = Number(cipher.openText(ROUTES, "distance_m", row.id, row.distanceM));
  const points = decodeRoutePoints(
    openJson(cipher, ROUTES, "points", row.id, row.points),
  );
  if (!Number.isFinite(distanceM) || points.length < 2) return null;
  return { startedAt: row.startedAt, endedAt: row.endedAt, distanceM, points };
};

/**
 * Every route of one person (subject null) or one of their subjects that
 * started between `from` and `to`, opened, with one audit row that counts
 * them (`personal.read.twin-recap-routes`), written before they are returned.
 * A vault that is locked, or locks during the read, gives no routes, so the
 * Recap still shows without its trail. A row that does not open for any
 * other reason is left out rather than shown wrong.
 */
export const readRoutesWith =
  (deps: RouteReadDeps) =>
  async (
    actor: string,
    userId: string,
    subjectId: string | null,
    from: Date,
    to: Date,
  ): Promise<readonly RouteRecord[]> => {
    const rows = await deps.findRows(userId, subjectId, from, to);
    let routes: RouteRecord[] = [];
    if (rows.length > 0) {
      try {
        const cipher = await deps.cipherFor(userId);
        routes = rows.flatMap((row) => {
          try {
            const route = openRow(cipher, row);
            return route === null ? [] : [route];
          } catch (error) {
            if (error instanceof PersonalDataLockedError) throw error;
            console.error(
              "[personal-routes] a route did not open:",
              (error as Error).name,
            );
            return [];
          }
        });
      } catch (error) {
        if (error instanceof PersonalDataLockedError) return [];
        throw error;
      }
    }
    // The read is audited before anything is returned; a failed append fails the read.
    await deps.append(
      personalReadEvent({ actor, purpose: "twin-recap-routes", rowCount: routes.length }),
    );
    return routes;
  };

export const readRoutes = readRoutesWith({
  findRows: (userId, subjectId, from, to) =>
    database().personalRoute.findMany({
      where: { userId, subjectId, startedAt: { gte: from, lt: to } },
      orderBy: { startedAt: "asc" },
      select: { id: true, startedAt: true, endedAt: true, distanceM: true, points: true },
    }),
  cipherFor: cipherForUser,
  append: (input) => append(database(), input),
});
