/** The Body twin viewer's fixed copy and stored panel ids (bodyloop-avatar.tsx re-exports them). */
export const BODY_TWIN_LOADING = "Loading body twin…";
export const BODY_MODEL_LOADING = "Loading 3D model…";
export const SCAN_LIST_LOADING = "Loading scans…";
export const SCAN_LIST_ERROR = "Could not load scans for this subject.";
export const BODYLOOP_NO_SCANS = "No scans for this subject.";
/** The lists came back 423: the vault locked, so the scans are there but unreadable. */
export const BODYLOOP_LOCKED =
  "Your data is locked. Reload the page and unlock it to see the scans.";
export const BODYLOOP_NO_MESH = "This scan has no 3D model yet. Sync it again.";
export const SCAN_SYNC = "Sync this scan";
export const SCAN_SYNC_AGAIN = "Sync again";

/** The sync button: a scan that has been here before, whole or in part, is synced again. */
export const syncLabelOf = (scan: "complete" | "incomplete" | "missing"): string =>
  scan === "missing" ? SCAN_SYNC : SCAN_SYNC_AGAIN;
export const SCAN_SET_DEFAULT = "Make default";
export const SCAN_CLEAR_DEFAULT = "Clear default";
export const SCAN_DEFAULT_TAG = "default";
/** The scanner lists it, the person deleted it here: it comes back only by Sync. */
export const SCAN_REMOVED_TAG = "deleted here";
export const SCAN_DEFAULT_FAILED = "Could not save the default scan.";
export const SCAN_SYNC_FAILED = "Could not sync this scan.";
export const SCAN_SYNC_RETRY = "Try again";
/** The cause after a failed sync, by reason (scan-sync.ts); none where it is this side's fault. */
const syncFailureCause = (reason: SyncFailureReason): string | null => {
  switch (reason) {
    case "locked":
      return "Your data is locked. Reload the page and unlock it.";
    case "token":
      return "The scanner did not accept the access token. Check BodyLoop in Connectors.";
    case "certificate":
      return "The scanner's certificate has changed. Check it with the scanner's operator before connecting again.";
    case "not-connected":
      return "BodyLoop is not connected. Connect it in Connectors.";
    case "not-found":
      return "The scanner no longer lists this scan.";
    case "scan-key":
      return "This person's scan key has changed. Check BodyLoop in Connectors.";
    case "unreachable":
      return "The scanner could not be reached. Check that it is on and connected.";
    case "scanner":
      return "The scanner did not answer as expected.";
    case "offline":
      return "Check the connection, then try again.";
    default:
      return null;
  }
};
type SyncFailureReason =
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
/** A failed sync by hand, by reason (scan-sync.ts). */
export function scanSyncFailedText(reason: SyncFailureReason): string {
  const cause = syncFailureCause(reason);
  return cause ? `${SCAN_SYNC_FAILED} ${cause}` : SCAN_SYNC_FAILED;
}
export const SCAN_AUTO_SYNC_FAILED = "Could not fetch the new scans.";
/** The automatic round stopped for a cause that is not the scanner's: it names no single scan. */
export const scanAutoSyncFailedText = (reason: SyncFailureReason): string => {
  const cause = syncFailureCause(reason);
  return cause && reason !== "not-found"
    ? `${SCAN_AUTO_SYNC_FAILED} ${cause}`
    : SCAN_AUTO_SYNC_FAILED;
};
/** The sync worked but the 3D model was skipped (scan-sync.ts); the limit is MAX_GLB_BYTES. */
export const scanModelSkippedText = (
  model: "too-large" | "failed" | "too-large-kept" | "failed-kept",
  limitMb: number,
): string => {
  const kept = model.endsWith("-kept");
  if (model.startsWith("too-large"))
    return kept
      ? `Measurements saved. This scan's 3D model is over the ${limitMb} MB limit. The earlier 3D model is kept.`
      : `Measurements saved. This scan's 3D model is over the ${limitMb} MB limit, so it was left out.`;
  return kept
    ? "Measurements saved. The 3D model could not be downloaded. The earlier 3D model is kept."
    : "Measurements saved. The 3D model could not be downloaded.";
};
export const scanAutoSyncing = (count: number): string =>
  count === 1
    ? "Fetching a new scan from the scanner…"
    : `Fetching ${count} new scans from the scanner…`;
export const SCAN_AUTO_SYNC_STOPPED =
  "The scanner stopped answering; the scans left can be synced by hand.";
export const BODY_VIEW_LOST =
  "The 3D view stopped: the browser lost its graphics context.";
export const BODY_VIEW_RELOAD = "Reload 3D view";
export const DEMO_NEEDS_WEBGL = "Demo body needs WebGL.";
export const SCAN_NEEDS_WEBGL = "Scan mesh needs WebGL.";
export const SCAN_LOAD_ERROR = "Could not load the scan model.";
export const TOOLBAR_PANEL = "View controls";
export const OVERLAYS_PANEL = "Scan overlays";

/** Stored keys of the viewer's collapsible panels (infrastructure/ui-kit/panel-memory.ts). */
export const PANEL_IDS = {
  toolbar: "twin-toolbar",
  overlays: "twin-scan-overlays",
  /** The Source fold, closed at first. */
  sources: "twin-source",
  /** Not a panel: the Heart chambers toggle (#53), kept the same way. */
  heartChambers: "twin-heart-chambers",
} as const;

/** Importing scans from a BodyLoop file export into a subject. */
export const EXPORT_IMPORT_COPY = {
  open: "Import BodyLoop export",
  importing: "Importing…",
  hint: "Choose each scan's .glb and .zip together, for example 01_Scan.glb and 01_Scan.zip. Personal details in the zip aren't read or sent.",
  sending: "importing…",
  stored: "stored",
  unpaired: "no matching .glb or .zip with the same name",
  unreadable: "could not read this export",
  failed: "could not be stored",
} as const;
