/**
 * Why a sync by hand failed, from the sync route's answer
 * (app/api/vitronic/subjects/[subjectId]/sync/route.ts):
 * - "locked": 423, the vault is locked (vault-gate);
 * - "too-large": 413, the scan's 3D model is over the size limit, so a retry cannot help;
 * - "scanner": 502, the scanner failed or refused (scanner-sync-error-response);
 * - "offline": the request never got an answer (a network error);
 * - "other": any other answer (not configured, signed out, not found…).
 */
export type SyncFailure = "locked" | "too-large" | "scanner" | "offline" | "other";

export type SyncResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; reason: SyncFailure }>;

const reasonOf = (status: number): SyncFailure =>
  status === 423
    ? "locked"
    : status === 413
      ? "too-large"
      : status === 502
        ? "scanner"
        : "other";

/** Asks the scanner for one scan of a subject; never throws. */
export const syncScan = async (
  subjectId: string,
  viatarId: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<SyncResult> => {
  try {
    const response = await fetcher(`/api/vitronic/subjects/${subjectId}/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ viatarId }),
    });
    return response.ok ? { ok: true } : { ok: false, reason: reasonOf(response.status) };
  } catch {
    return { ok: false, reason: "offline" };
  }
};

/** A retry can help unless the scan is too large or the vault must be unlocked first. */
export const syncRetryHelps = (reason: SyncFailure): boolean =>
  reason !== "too-large" && reason !== "locked";

/** A failure belongs to one person and one scan: shown only while both are on screen. */
export type ShownSyncFailure = Readonly<{
  subjectId: string;
  viatarId: number;
  reason: SyncFailure;
}>;

export const syncFailureFor = (
  failure: ShownSyncFailure | null,
  subjectId: string,
  viatarId: number,
): SyncFailure | null =>
  failure && failure.subjectId === subjectId && failure.viatarId === viatarId
    ? failure.reason
    : null;
