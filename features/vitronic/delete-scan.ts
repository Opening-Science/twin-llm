import type { AppendInput } from "@/packages/audit/append";

/**
 * Deletes one stored body scan: its measurements, its 3D model file and the
 * viewer's pin on it. Pure over a store, so the order can be tested; the
 * database and the files are in `delete-scan-store.ts`.
 *
 * Everything happens inside one transaction, the file last. A file that stays
 * undoes the rest, so the scan remains listed and the person can try once more;
 * no row goes without its log entry. A sync that saves the same scan meanwhile
 * waits for the end and then stores a scan of its own, which is listed again:
 * no model file is left with no scan that shows it.
 *
 * Two scans of one owner can share a file (the same model imported for two
 * people): it goes with the last of them. Writing the log entry takes the log's
 * lock, so of two such deletes at once the second sees that the first is done.
 */

/** The person deleted one stored scan. Holds the scan's number, never a measurement. */
export const VITRONIC_SCAN_DELETE_AUDIT_TOOL = "vitronic.scan.delete";

export type ScanRequest = Readonly<{
  userId: string;
  actor: string;
  subjectId: string;
  viatarId: number;
}>;

export type StoredScan = Readonly<{
  id: string;
  subjectId: string;
  viatarId: number;
  glbSha256: string | null;
}>;

export type ScanDeleteSteps = Readonly<{
  /** The owner's stored scan, or null for anyone else's and for one that is not stored. */
  find: () => Promise<StoredScan | null>;
  /** The row and the pin; false when the scan was saved anew since `find`. */
  removeRow: (scan: StoredScan) => Promise<boolean>;
  log: (entry: AppendInput) => Promise<unknown>;
  /** Whether a scan of the owner still points at this model file. */
  modelUsed: (sha: string) => Promise<boolean>;
}>;

export type ScanDeleteStore = Readonly<{
  /** Runs the steps in one transaction; a throw undoes them all. */
  transaction: <T>(
    request: ScanRequest,
    work: (steps: ScanDeleteSteps) => Promise<T>,
  ) => Promise<T>;
  /** Removes the file and looks again; true only when it is gone. */
  removeModel: (userId: string, sha: string) => Promise<boolean>;
}>;

/** What became of the 3D model: `shared` stays, for another scan that uses it. */
export type DeletedModel = "deleted" | "none" | "shared";

/**
 * - `not-found`: not stored, or not this person's;
 * - `model-left`: the file could not be removed, so nothing was deleted;
 * - `changed`: the scan was saved anew at the same moment; nothing was deleted;
 * - `model-only`: the file went, then the database failed: the measurements are still there.
 */
export type ScanDeleteRefusal = "not-found" | "model-left" | "changed" | "model-only";

export type ScanDeleteResult =
  | Readonly<{ ok: true; model: DeletedModel }>
  | Readonly<{ ok: false; reason: ScanDeleteRefusal }>;

/** Thrown inside the transaction to undo it, with the reason for the person. */
class ScanDeleteStopped extends Error {
  constructor(readonly reason: ScanDeleteRefusal) {
    super(reason);
    this.name = "ScanDeleteStopped";
  }
}

export const deleteScan = async (
  store: ScanDeleteStore,
  request: ScanRequest,
): Promise<ScanDeleteResult> => {
  const { userId, actor, subjectId, viatarId } = request;
  // Mutable on purpose: a file does not come back when the transaction is undone.
  const file = { gone: false };
  try {
    const model = await store.transaction<DeletedModel>(request, async (steps) => {
      const scan = await steps.find();
      if (scan === null) throw new ScanDeleteStopped("not-found");
      if (!(await steps.removeRow(scan))) throw new ScanDeleteStopped("changed");
      const sha = scan.glbSha256;
      await steps.log({
        actor,
        sessionId: userId,
        subjectRef: subjectId,
        tool: VITRONIC_SCAN_DELETE_AUDIT_TOOL,
        args: { subjectId, viatarId },
        result: { hadModel: sha !== null },
        rowCount: 1,
      });
      if (sha === null) return "none";
      // After the log entry, never before it: see the note on its lock above.
      if (await steps.modelUsed(sha)) return "shared";
      if (!(await store.removeModel(userId, sha)))
        throw new ScanDeleteStopped("model-left");
      file.gone = true;
      return "deleted";
    });
    return { ok: true, model };
  } catch (error) {
    if (error instanceof ScanDeleteStopped) return { ok: false, reason: error.reason };
    if (file.gone) return { ok: false, reason: "model-only" };
    throw error;
  }
};
