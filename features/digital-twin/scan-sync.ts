/**
 * Why a sync by hand failed, from the sync route's answer
 * (app/api/vitronic/subjects/[subjectId]/sync/route.ts): its reason code
 * (scanner-sync-error-response.ts), or the status where there is none:
 * - "locked": 423, the vault is locked (vault-gate);
 * - "token": the scanner did not accept the access token;
 * - "certificate": the scanner's certificate no longer matches the saved one;
 * - "not-connected": BodyLoop is not connected;
 * - "not-found": the scanner no longer lists the scan;
 * - "scan-key": the subject's scan key changed meanwhile;
 * - "unreachable": the scanner could not be reached;
 * - "scanner": the scanner answered with an error;
 * - "offline": the request never got an answer from this site (a network error);
 * - "server": a fault on this side (the database…), worth another try;
 * - "other": any other answer (not configured, signed out…), where a retry cannot help.
 */
export type SyncFailure =
  | "locked"
  | "token"
  | "certificate"
  | "not-connected"
  | "not-found"
  | "scan-key"
  | "unreachable"
  | "scanner"
  | "offline"
  | "server"
  | "other";

/**
 * What became of the scan's 3D model when the sync worked (scan-model.ts): the
 * measurements are saved; "-kept" says an earlier model of the scan stays stored.
 */
export type SyncedModel =
  "saved" | "none" | "too-large" | "failed" | "too-large-kept" | "failed-kept";

export type SyncResult =
  | Readonly<{ ok: true; model: SyncedModel }>
  | Readonly<{ ok: false; reason: SyncFailure }>;

const REASONS: Readonly<Record<string, SyncFailure>> = {
  token: "token",
  certificate: "certificate",
  "not-connected": "not-connected",
  "not-found": "not-found",
  "scan-key": "scan-key",
  unreachable: "unreachable",
  scanner: "scanner",
  server: "server",
};

const MODELS: ReadonlySet<string> = new Set<SyncedModel>([
  "saved",
  "none",
  "too-large",
  "failed",
  "too-large-kept",
  "failed-kept",
]);

const field = (body: unknown, key: string): unknown =>
  body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;

const reasonOf = (status: number, body: unknown): SyncFailure => {
  if (status === 423) return "locked";
  const reason = field(body, "reason");
  return (typeof reason === "string" && REASONS[reason]) || "other";
};

const modelOf = (body: unknown): SyncedModel => {
  const model = field(body, "model");
  return typeof model === "string" && MODELS.has(model)
    ? (model as SyncedModel)
    : "saved";
};

/** Asks the scanner for one scan of a subject; never throws. */
export const syncScan = async (
  subjectId: string,
  viatarId: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<SyncResult> => {
  let response: Response;
  try {
    response = await fetcher(`/api/vitronic/subjects/${subjectId}/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ viatarId }),
    });
  } catch {
    return { ok: false, reason: "offline" };
  }
  const body: unknown = await response.json().catch(() => null);
  return response.ok
    ? { ok: true, model: modelOf(body) }
    : { ok: false, reason: reasonOf(response.status, body) };
};

/**
 * A retry can help only where the cause may pass by itself: never after a refused token,
 * a changed certificate, no connection, a scan the scanner no longer has, a changed scan
 * key, a locked vault or an answer without a code (not configured, signed out…).
 */
export const syncRetryHelps = (reason: SyncFailure): boolean =>
  reason === "unreachable" ||
  reason === "scanner" ||
  reason === "offline" ||
  reason === "server";

/** The model was skipped and fetching it again can help (a failed download, not the size). */
export const modelRetryHelps = (model: SyncedModel): boolean =>
  model === "failed" || model === "failed-kept";

/** The sync worked but the model was skipped: worth a line on the page. */
export const modelSkipped = (
  model: SyncedModel,
): model is Exclude<SyncedModel, "saved" | "none"> =>
  model !== "saved" && model !== "none";

/** A failure or a skipped model belongs to one person and one scan: shown only while both are on screen. */
export type ShownSyncFailure = Readonly<{
  subjectId: string;
  viatarId: number;
  reason: SyncFailure;
}>;

export type ShownSyncModel = Readonly<{
  subjectId: string;
  viatarId: number;
  model: SyncedModel;
}>;

const onScreen = <T extends { subjectId: string; viatarId: number }>(
  shown: T | null,
  subjectId: string,
  viatarId: number,
): T | null =>
  shown && shown.subjectId === subjectId && shown.viatarId === viatarId ? shown : null;

export const syncFailureFor = (
  failure: ShownSyncFailure | null,
  subjectId: string,
  viatarId: number,
): SyncFailure | null => onScreen(failure, subjectId, viatarId)?.reason ?? null;

export const syncModelFor = (
  note: ShownSyncModel | null,
  subjectId: string,
  viatarId: number,
): SyncedModel | null => onScreen(note, subjectId, viatarId)?.model ?? null;

/** The automatic sync fetched these scans of this subject: a failure shown for one of them is over. */
export const clearedBySync = <T extends { subjectId: string; viatarId: number }>(
  shown: T | null,
  subjectId: string,
  synced: readonly number[],
): T | null =>
  shown && shown.subjectId === subjectId && synced.includes(shown.viatarId)
    ? null
    : shown;

/** Why the automatic sync stopped: the scanner only when it is the scanner. */
export const autoSyncStoppedByScanner = (reason: SyncFailure): boolean =>
  reason === "unreachable" || reason === "scanner" || reason === "offline";
