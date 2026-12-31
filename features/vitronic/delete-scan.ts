import type { AppendInput } from "@/packages/audit/append";

/**
 * Deletes one stored body scan: its measurements, its 3D model file and the
 * viewer's pin on it. Pure over a store, so the order can be tested; the
 * database and the files are in `delete-scan-store.ts`.
 *
 * The file goes first and is looked for again. A file that stays stops the
 * delete with the row still there, so the scan remains listed and the person
 * can try once more; the other way round, a scan's shape could stay on disk
 * with nothing in the app left to show it. The row and its log entry are then
 * written in one transaction: never one without the other.
 *
 * Two scans of one owner can share a file (the same model imported for two
 * people): it goes with the last of them.
 */

/** The person deleted one stored scan. Holds the scan's number, never a measurement. */
export const VITRONIC_SCAN_DELETE_AUDIT_TOOL = "vitronic.scan.delete";

export type StoredScan = Readonly<{
  id: string;
  subjectId: string;
  viatarId: number;
  glbSha256: string | null;
}>;

export type ScanDeleteStore = Readonly<{
  /** The owner's stored scan, or null for anyone else's and for one that is not stored. */
  find: (
    where: Readonly<{ userId: string; subjectId: string; viatarId: number }>,
  ) => Promise<StoredScan | null>;
  /** Whether another of the owner's scans points at the same model file. */
  modelUsedElsewhere: (
    userId: string,
    sha: string,
    exceptScanId: string,
  ) => Promise<boolean>;
  /** Removes the file and looks again; true only when it is gone. */
  removeModel: (userId: string, sha: string) => Promise<boolean>;
  /**
   * The row, the pin and the log entry, in one transaction. False, with nothing
   * changed, when the scan was synced or deleted meanwhile.
   */
  removeRow: (userId: string, scan: StoredScan, entry: AppendInput) => Promise<boolean>;
}>;

/** What became of the 3D model: `shared` stays, for another scan that uses it. */
export type DeletedModel = "deleted" | "none" | "shared";

export type ScanDeleteResult =
  | Readonly<{ ok: true; model: DeletedModel }>
  /** `model-left`: the file could not be removed. `changed`: the scan changed meanwhile. */
  | Readonly<{ ok: false; reason: "not-found" | "model-left" | "changed" }>;

export const deleteScan = async (
  store: ScanDeleteStore,
  request: Readonly<{
    userId: string;
    actor: string;
    subjectId: string;
    viatarId: number;
  }>,
): Promise<ScanDeleteResult> => {
  const { userId, actor, subjectId, viatarId } = request;
  const scan = await store.find({ userId, subjectId, viatarId });
  if (scan === null) return { ok: false, reason: "not-found" };

  const sha = scan.glbSha256;
  const shared = sha !== null && (await store.modelUsedElsewhere(userId, sha, scan.id));
  if (sha !== null && !shared && !(await store.removeModel(userId, sha)))
    return { ok: false, reason: "model-left" };

  const removed = await store.removeRow(userId, scan, {
    actor,
    sessionId: userId,
    subjectRef: subjectId,
    tool: VITRONIC_SCAN_DELETE_AUDIT_TOOL,
    args: { subjectId, viatarId },
    result: { hadModel: sha !== null },
    rowCount: 1,
  });
  if (!removed) return { ok: false, reason: "changed" };
  if (sha === null) return { ok: true, model: "none" };
  if (!shared) return { ok: true, model: "deleted" };

  // The other scan may have been deleted at the same moment: then the file is ours to remove.
  if (await store.modelUsedElsewhere(userId, sha, scan.id))
    return { ok: true, model: "shared" };
  return (await store.removeModel(userId, sha))
    ? { ok: true, model: "deleted" }
    : { ok: false, reason: "model-left" };
};
