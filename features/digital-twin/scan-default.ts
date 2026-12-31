import { scanSyncState } from "@/packages/vitronic/viatars";

export type ScanListInput = Readonly<{
  viatarId: number;
  crtime: string | null;
  presetName?: string | null;
  removed?: boolean;
}>;

export type SnapshotListInput = Readonly<{
  viatarId: number;
  hasAvatar: boolean;
  presetName?: string | null;
  properties: readonly unknown[];
  markers?: unknown;
  measures?: unknown;
}>;

export type ListedScan = Readonly<{
  viatarId: number;
  crtime: string | null;
  synced: boolean;
  incomplete: boolean;
  presetName: string | null;
  removed?: true;
}>;

/** Live scanner rows joined with stored snapshots, plus stored rows the scanner no longer lists. */
export const mergeScanRows = (
  scans: readonly ScanListInput[],
  snapshots: readonly SnapshotListInput[],
  subjectKind: "scanner" | "file",
): readonly ListedScan[] => {
  const byViatar = new Map(snapshots.map((row) => [row.viatarId, row] as const));
  const live = scans.map((scan) => {
    const snap = byViatar.get(scan.viatarId);
    const state = scanSyncState({
      subjectKind,
      snapshot: snap
        ? {
            viatarId: snap.viatarId,
            hasAvatar: snap.hasAvatar,
            markers: snap.markers,
            measures: snap.measures,
            properties: snap.properties,
            presetName: snap.presetName ?? scan.presetName ?? null,
            crtime: scan.crtime,
          }
        : null,
    });
    return {
      viatarId: scan.viatarId,
      crtime: scan.crtime,
      synced: state === "complete",
      incomplete: state === "incomplete",
      presetName: scan.presetName ?? snap?.presetName ?? null,
      ...(scan.removed === true && !snap ? { removed: true as const } : {}),
    };
  });
  const listedIds = new Set(live.map((row) => row.viatarId));
  const extras = snapshots
    .filter((row) => !listedIds.has(row.viatarId))
    .map((row) => {
      const state = scanSyncState({
        subjectKind,
        snapshot: {
          viatarId: row.viatarId,
          hasAvatar: row.hasAvatar,
          markers: row.markers,
          measures: row.measures,
          properties: row.properties,
          presetName: row.presetName ?? null,
        },
      });
      return {
        viatarId: row.viatarId,
        crtime: null,
        synced: state === "complete",
        incomplete: state === "incomplete",
        presetName: row.presetName ?? null,
      };
    });
  return [...live, ...extras];
};

const syncRank = (row: ListedScan): number => (row.synced ? 0 : row.incomplete ? 1 : 2);

/**
 * The calendar day of a scan. Stored rows carry a bare date and live rows a full
 * timestamp, so comparing whole times would put a live row above a stored one
 * taken the same day; the day plus the scan number orders both alike.
 */
const scanDay = (crtime: string | null): string => {
  const day = crtime?.slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
};

/** Newest day first, then the higher scan number; rows without a day go last. */
export const newestScanFirst = (
  a: Readonly<{ viatarId: number; crtime: string | null }>,
  b: Readonly<{ viatarId: number; crtime: string | null }>,
): number =>
  scanDay(b.crtime).localeCompare(scanDay(a.crtime)) || b.viatarId - a.viatarId;

/** Synced first, then incomplete, then not synced; newest first within each group. */
export const orderScans = (rows: readonly ListedScan[]): readonly ListedScan[] =>
  [...rows].sort((a, b) => syncRank(a) - syncRank(b) || newestScanFirst(a, b));

/** Pinned scan while it is still synced, else the newest synced scan, else the first row. */
export const pickDefaultScan = (
  rows: readonly ListedScan[],
  pinnedViatarId: number | null,
): number | undefined => {
  const pinned = rows.find((row) => row.viatarId === pinnedViatarId && row.synced);
  if (pinned) return pinned.viatarId;
  const ordered = orderScans(rows);
  return (ordered.find((row) => row.synced) ?? ordered[0])?.viatarId;
};
