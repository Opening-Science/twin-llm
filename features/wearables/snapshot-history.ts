import { type Bundle, type BundleEntry, type Observation } from "fhir/r4";

import { utcDay } from "@/infrastructure/day-key";
import { openNullableJson, type FieldCipher } from "@/infrastructure/field-cipher";
import {
  dayAfter,
  dayBefore,
  isCalendarDay,
} from "@/packages/query-tools/replay/local-time";

/**
 * A wearable's whole stored history as one bundle (#1053). Each sync stores
 * its window as a snapshot, and windows overlap when a person syncs again
 * or walks back through their history. Your Day, Replay and Twin Recap read
 * the merged bundle, so days only an older snapshot holds still show.
 *
 * Per metric and day, the newest snapshot whose window covers that day wins
 * and older readings of the same metric that day are dropped. A day no
 * window covers (a sliver at a window's edge, such as a UTC timestamp just
 * before a local midnight) goes to the newest snapshot that has it.
 * Anything not dated, such as the Patient with an age or a Device, comes
 * from the newest snapshot only.
 *
 * Pure apart from `openHistoryRows`, which only opens sealed text with a
 * cipher it is handed.
 */

/** How far back a history read goes at most; the same floor as a full-history sync (#1058). */
export const HISTORY_FLOOR_YEARS = 5;

/**
 * At most this many snapshots are opened for one read: a year of daily
 * syncs that all overlap the range asked for. Newest first, so the cap
 * drops the oldest.
 */
export const HISTORY_SNAPSHOT_LIMIT = 366;

export type HistorySnapshot = Readonly<{
  id: string;
  syncedAt: Date;
  startDate: string;
  endDate: string;
  bundle: unknown;
}>;

/** The days a reader wants, inclusive. */
export type HistoryWindow = Readonly<{ from: string; to: string }>;

const isBundle = (value: unknown): value is Bundle =>
  typeof value === "object" &&
  value !== null &&
  Reflect.get(value, "resourceType") === "Bundle";

/** Newest first; the id breaks a tie so the order never depends on the input. */
const newestFirst = (a: HistorySnapshot, b: HistorySnapshot): number =>
  b.syncedAt.getTime() - a.syncedAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

const metricOf = (observation: Observation): string | null => {
  const codings = (observation.code?.coding ?? [])
    .flatMap(({ system, code }) => (code ? [`${system ?? ""}|${code}`] : []))
    .sort();
  if (codings.length > 0) return codings.join(",");
  return observation.code?.text ? `text:${observation.code.text}` : null;
};

const dayOf = (observation: Observation): string | null => {
  const stamp =
    observation.effectiveDateTime ??
    observation.effectiveInstant ??
    observation.effectivePeriod?.start ??
    observation.effectivePeriod?.end;
  const day = stamp?.slice(0, 10);
  return day !== undefined && isCalendarDay(day) ? day : null;
};

type Dated = Readonly<{ key: string; day: string }>;

/** The metric and day an entry counts for, or null when it is not dated. */
const datedOf = (entry: BundleEntry): Dated | null => {
  if (entry.resource?.resourceType !== "Observation") return null;
  const observation = entry.resource as Observation;
  const metric = metricOf(observation);
  const day = dayOf(observation);
  return metric === null || day === null
    ? null
    : { key: JSON.stringify([metric, day]), day };
};

const covers = (snapshot: HistorySnapshot, day: string): boolean =>
  snapshot.startDate <= day && day <= snapshot.endDate;

/**
 * One bundle across a person's snapshots for one provider, or null when
 * none holds a bundle. Entries keep their order within a snapshot, oldest
 * snapshot first, so a single snapshot reads exactly as it was stored.
 */
export const mergeSnapshotBundles = (
  snapshots: readonly HistorySnapshot[],
): Bundle | null => {
  const ordered = [...snapshots]
    .filter((snapshot) => isBundle(snapshot.bundle))
    .sort(newestFirst);
  const newest = ordered[0];
  if (newest === undefined || !isBundle(newest.bundle)) return null;
  if (ordered.length === 1) return newest.bundle;

  // Per metric and day: the newest covering snapshot, else the newest with it.
  const covering = new Map<string, string>();
  const fallback = new Map<string, string>();
  for (const snapshot of ordered) {
    const bundle = snapshot.bundle as Bundle;
    for (const entry of bundle.entry ?? []) {
      const dated = datedOf(entry);
      if (dated === null) continue;
      if (!fallback.has(dated.key)) fallback.set(dated.key, snapshot.id);
      if (!covering.has(dated.key) && covers(snapshot, dated.day)) {
        covering.set(dated.key, snapshot.id);
      }
    }
  }

  const entry = [...ordered].reverse().flatMap((snapshot) =>
    ((snapshot.bundle as Bundle).entry ?? []).filter((one) => {
      const dated = datedOf(one);
      if (dated === null) return snapshot.id === newest.id;
      return (covering.get(dated.key) ?? fallback.get(dated.key)) === snapshot.id;
    }),
  );
  return { ...newest.bundle, entry };
};

/** The same calendar date `years` back; a 29 February with no twin rolls on to 1 March. */
const yearsBefore = (day: string, years: number): string => {
  const [y, m, d] = day.split("-").map(Number);
  return utcDay(new Date(Date.UTC((y ?? 0) - years, (m ?? 1) - 1, d ?? 1)));
};

/**
 * Prisma `where` for the snapshots whose window can hold a day of `window`:
 * padded a day each side for time zones, and never before the floor.
 * Snapshot dates are plain YYYY-MM-DD text, so text order is date order.
 */
export const historyWindowWhere = (window: HistoryWindow, today: string) => {
  const floor = yearsBefore(today, HISTORY_FLOOR_YEARS);
  const from = dayBefore(window.from);
  return {
    startDate: { lte: dayAfter(window.to) },
    endDate: { gte: from < floor ? floor : from },
  };
};

export type HistoryRow = Readonly<{
  id: string;
  syncedAt: Date;
  startDate: string;
  endDate: string;
  fhirBundle: string | null;
}>;

/** Opens each row's bundle the way the latest-snapshot readers do, then merges them. */
export const openHistoryRows = (
  cipher: FieldCipher,
  table: string,
  rows: readonly HistoryRow[],
): Bundle | null =>
  mergeSnapshotBundles(
    rows.map(({ id, syncedAt, startDate, endDate, fhirBundle }) => ({
      id,
      syncedAt,
      startDate,
      endDate,
      bundle: openNullableJson(cipher, table, "fhirBundle", id, fhirBundle),
    })),
  );

/** The `select` a history read needs: no summary, which can be large and is not used. */
export const HISTORY_SELECT = {
  id: true,
  syncedAt: true,
  startDate: true,
  endDate: true,
  fhirBundle: true,
} as const;

/** Today's UTC day, the clock the history floor is counted from. */
export const todayUtc = (): string => utcDay(new Date());
