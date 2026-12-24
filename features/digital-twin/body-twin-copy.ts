/** The Body twin viewer's fixed copy and stored panel ids (bodyloop-avatar.tsx re-exports them). */
export const BODY_TWIN_LOADING = "Loading body twin…";
export const BODY_MODEL_LOADING = "Loading 3D model…";
export const SCAN_LIST_LOADING = "Loading scans…";
export const SCAN_LIST_ERROR = "Could not load scans for this subject.";
export const BODYLOOP_NO_SCANS = "No scans for this subject.";
/** The lists came back 423: the vault locked, so the scans are there but unreadable. */
export const BODYLOOP_LOCKED =
  "Your data is locked. Reload the page and unlock it to see the scans.";
export const BODYLOOP_NO_MESH = "No 3D model stored for this scan — Sync again";
export const SCAN_SYNC = "Sync this scan";
export const SCAN_SYNC_AGAIN = "Sync again";
export const SCAN_RESYNC = "Re-sync";
export const SCAN_SET_DEFAULT = "Set as default";
export const SCAN_CLEAR_DEFAULT = "Clear default";
export const SCAN_DEFAULT_TAG = "default";
export const SCAN_DEFAULT_FAILED = "Could not save the default scan.";
export const SCAN_SYNC_FAILED = "Could not sync this scan.";
export const SCAN_SYNC_RETRY = "Try again";
/** A failed sync by hand, by reason (scan-sync.ts). */
export const scanSyncFailedText = (
  reason: "locked" | "too-large" | "scanner" | "offline" | "other",
): string =>
  reason === "locked"
    ? `${SCAN_SYNC_FAILED} Your data is locked. Reload the page and unlock it.`
    : reason === "too-large"
      ? "This scan is too large to sync."
      : reason === "scanner"
        ? `${SCAN_SYNC_FAILED} The scanner did not answer as expected.`
        : reason === "offline"
          ? `${SCAN_SYNC_FAILED} Check the connection, then try again.`
          : SCAN_SYNC_FAILED;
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
  /** Not a panel: the Heart chambers toggle (#53), kept the same way. */
  heartChambers: "twin-heart-chambers",
} as const;

/** Importing scans from a BodyLoop file export into a subject. */
export const EXPORT_IMPORT_COPY = {
  open: "Import BodyLoop export",
  importing: "Importing…",
  hint: "Pick each scan's .glb and .zip from the export (01_Scan.glb with 01_Scan.zip). The person's details in the zip are not read or sent.",
  sending: "importing…",
  stored: "stored",
  unpaired: "no matching .glb or .zip with the same name",
  unreadable: "could not read this export",
  failed: "could not be stored",
} as const;
