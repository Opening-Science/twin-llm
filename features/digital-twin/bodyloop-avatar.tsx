"use client";

import { Canvas } from "@react-three/fiber";
import { createPortal } from "react-dom";
import { SlidersHorizontal } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ACESFilmicToneMapping,
  Box3,
  type Group,
  type Object3D,
  PerspectiveCamera,
  type Vector3,
} from "three";
import { type OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { VitronicPropertyRow } from "@/features/vitronic/vitronic-status-view";
import {
  LABEL_HINT,
  VITRONIC_SUBJECT_SOURCE_SCANNER,
} from "@/features/vitronic/subject-schema";
import {
  ANNY_CODE_LICENCE_URL,
  ANNY_PAPER_URL,
  ANNY_SHAPE_LICENCE_URL,
  DEMO_BODIES,
  demoBodyApiUrl,
  demoBodyIdFor,
} from "@/packages/anatomy/demo-bodies";
import { type Highlight } from "@/packages/anatomy/highlight";
import { ATLASES, type AtlasScheme } from "@/packages/anatomy/manifest";
import { MAX_GLB_MB } from "@/packages/vitronic/glb-limit";
import { RIGGED_ATTRIBUTION, riggedBodyApiUrl } from "@/packages/anatomy/rigged-bodies";
import { ORGANS_STOP } from "@/packages/anatomy/layers";
import {
  focusDepth,
  focusHighlights,
  twinFocus,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";
import { Button } from "@/infrastructure/ui-kit/button";
import {
  CollapsiblePanel,
  usePanelOpen,
} from "@/infrastructure/ui-kit/collapsible-panel";
import { Field } from "@/infrastructure/ui-kit/field";
import {
  AnatomyControls,
  type AnatomyPart,
  type ApartControl,
  AtlasCredit,
} from "./anatomy/anatomy-controls";
import { TakeApartLayerNames } from "./anatomy/take-apart-slider";
import {
  type ApartBorrow,
  apartAtlasStep,
  apartViewOf,
  createTakeApartStore,
  takeApartMissing,
} from "./anatomy/take-apart-store";
import { TakeApartCredits } from "./anatomy/take-apart-slider";
import { AnatomyLayers } from "./anatomy/anatomy-layers";
import { readScanFrame } from "./anatomy/scan-frame";
import { captureScanCamera } from "./day/scan-camera-handoff";
import { glucoseUnavailable, type GlucoseStatus } from "./anatomy/glucose-flow";
import { type GlucoseControlModel } from "./anatomy/glucose-control";
import { skeletonUrlFor } from "./anatomy/female-skeleton";
import { skeletonVersion } from "@/packages/anatomy/skeletons";
import { CT_REFERENCE_FAILED } from "./anatomy/anatomy-copy";
import { ctReferenceAvailable, ctReferenceUrl } from "./anatomy/ct-reference";
import { CtReferenceScene } from "./anatomy/ct-reference-scene";
import { fullBodyVesselsOn } from "./anatomy/standalone-vasculature";
import { demoStanceFor, fittedAvailable, fittedShown } from "./anatomy/fitted-option";
import { highlightOptions, highlightValue } from "./anatomy/highlight-options";
import { hasSystemsOnly, partRows, partsNote } from "./anatomy/part-rows";
import {
  BodyPanel,
  type BodyPanelProps,
  type PanelTab,
  type PartsModel,
  partsPrompt,
} from "./body-panel";
import { useBiomarkerTab } from "./biomarkers/use-biomarker-tab";
import { SubjectWhoopRow } from "./subject-whoop-row";
import { BodyLoopExportImport } from "./bodyloop-export-import";
import {
  DEMO_BODY_NOTE,
  DEMO_BODY_PICKER,
  DEMO_LOAD_ERROR,
  DEMO_SEX_LABEL,
  type DemoSex,
} from "./anatomy/demo-copy";
import { atlasShown, organsViewOn } from "./anatomy/anatomy-state";
import { useAnatomyView } from "./anatomy/use-anatomy-view";
import { BodyMotion } from "./motion/body-motion";
import { motionLines } from "./motion/motion-copy";
import { useBodyMotion } from "./motion/use-body-motion";
import { BEAT_FOCUS_PREFIX, beatFocusMove } from "./day/kiosk/beat-focus";
import { DAY_FOCUS_FROM, MY_DAY_TITLE } from "./day/kiosk/day-copy";
import { MyDayPanel } from "./day/kiosk/my-day-panel";
import { useMyDay } from "./day/kiosk/use-my-day";
import { DayMotionBar } from "./motion/day-motion-bar";
import { useDayMotion } from "./motion/use-day-motion";
import {
  EnvironmentBar,
  EnvironmentPanel,
  ResearchLine,
} from "./environment/environment-bar";
import { createAnchorStore } from "./environment/card-anchor";
import {
  ENVIRONMENT_LABEL,
  PANEL_TEXT,
  pickedLabel,
  VIEW_LABEL,
} from "./environment/environment-copy";
import { PartCard, PickDot, ProjectAnchor } from "./environment/pick-card";
import { pickedPartHref } from "./organ/organ-page";
import { IDLE_STATUS, type LiveStatus } from "./live/live-conditioning";
import { LiveLines } from "./live/live-lines";
import { heartAnimationRate } from "./live/heart-rate-control";
import { type LiveVitalMode } from "./live/live-vitals-control";
import { heartRhythmOf } from "./live/heart-rhythm";
import { NIGHT_NEEDS_READINGS } from "./live/live-copy";
import { NightPlayback, useNightPlayback } from "./live/night-playback";
import { nightPlaybackFor } from "./live/night-series";
import {
  heartPickDismissal,
  linkedRows,
  pickHighlight,
  pickHighlights,
  pickVisible,
  type Picked,
} from "./environment/pick-part";
import {
  HEMISPHERE_GROUND,
  HEMISPHERE_SKY,
  INLINE_LIGHT,
  lookFor,
} from "./environment/environment-look";
import { useEnvironment, useLocalHour } from "./environment/use-environment";
import { WALK_SURFACE_ATTR } from "./environment/walk-controls";
import { type BodySex } from "./anatomy/atlas-sex";
import {
  DEMO_SUBJECT_ID,
  defaultSubjectId,
  demoBodySex,
  isDemoSubject,
  PEOPLE_FAILED,
  PEOPLE_LOADING,
  PEOPLE_TRY_AGAIN,
  shownSubjectId,
  subjectOptions,
  type DemoSexPick,
} from "./demo-subject";
import { atlasForOrgan, type BodyViewRequest, litOrgan } from "./body-slices";
import { subjectToShare } from "./picked-person";
import {
  ctLinkStep,
  linkStep,
  linkTaken,
  organPick,
  twinLinkHref,
  type TwinLink,
} from "./twin-link";
import { mergeScanRows, orderScans, pickDefaultScan } from "./scan-default";
import { type ScanDeleteOutcome } from "./scan-delete";
import { ScanDeleteButton } from "./scan-delete-button";
import { initialAutoRotate } from "./scan-materials";
import { useTwinPalette } from "./use-twin-palette";
import { HeartFocus, type CameraFocusRequest } from "./heart-focus";
import {
  DEFAULT_OVERLAYS,
  parseSnapshotGeometry,
  visibleMarkers,
  visibleMeasures,
  type OverlayToggles,
} from "./scan-overlays";
import {
  choiceFor,
  LANDMARKS_START,
  landmarkView,
  type ScanChoice,
} from "./landmark-view";
import { ScanOverlayBox, ScanOverlayChoices } from "./scan-overlay-box";
import { hasMeasured, measuredKit, type MeasuredKit } from "./measured-kit";
import { type TwinContext } from "./page-sections";
import { initialPanel, panelReducer } from "./panel-state";
import { cn } from "@/infrastructure/ui";
import { BottomSheet } from "@/infrastructure/ui-kit/bottom-sheet";
import { focusIfFree } from "@/infrastructure/ui-kit/focus-free";
import { useBelowLg } from "@/infrastructure/ui-kit/use-below-lg";
import { type ViewSection, ViewFace, type ViewFaceToolbar } from "./view-face";
import { SOURCE_FOLD, VIEW_BUTTON, VIEW_CLOSE, VIEW_TITLE } from "./view-face-copy";
import {
  closeOnCardEscape,
  isResetKey,
  keyTarget,
  onFullScreenChange,
  viewEscapeAction,
  viewPlacement,
} from "./view-keys";
import { ViewToolbar } from "./view-toolbar";
import { TwinHeroViewport, useTwinHeroBodySex } from "./twin-hero-stage";
import { useWheelGate, WHEEL_ZOOM_HINT } from "./wheel-zoom";

import { BodyTwinLoading, BodyViewportLoading } from "./body-twin-loading";
import {
  BODY_MODEL_LOADING,
  SCAN_LIST_LOADING,
  SCAN_LIST_ERROR,
  BODYLOOP_LOCKED,
  BODYLOOP_NO_SCANS,
  BODYLOOP_NO_MESH,
  SCAN_SYNC,
  SCAN_SYNC_AGAIN,
  SCAN_SYNC_RETRY,
  scanAutoSyncFailedText,
  scanModelSkippedText,
  scanSyncFailedText,
  SCAN_RESYNC,
  SCAN_SET_DEFAULT,
  SCAN_CLEAR_DEFAULT,
  SCAN_DEFAULT_FAILED,
  SCAN_AUTO_SYNC_STOPPED,
  scanAutoSyncing,
  BODY_VIEW_LOST,
  BODY_VIEW_RELOAD,
  DEMO_NEEDS_WEBGL,
  SCAN_NEEDS_WEBGL,
  SCAN_LOAD_ERROR,
  TOOLBAR_PANEL,
  PANEL_IDS,
} from "./body-twin-copy";
import {
  type BodyTwinSubject,
  type BodyTwinScan,
  type BodyTwinSnapshot,
  type BodyTwinPreview,
} from "./body-twin-types";
import {
  AUTO_ROTATE_IDLE_MS,
  MAX_ZOOM_DISTANCE,
  ZOOM_STEP,
  ScanEnvironment,
  BodyScan,
  useWebglAvailable,
  ContextLossWatcher,
} from "./scan-scene";
import { scanLabel, isScansPayload, isSnapshotsPayload } from "./body-twin-payloads";
import { loadSubjects } from "./load-subjects";
import { autoSyncScans, scansToAutoSync } from "./scan-auto-sync";
import {
  type ShownSyncFailure,
  autoSyncStoppedByScanner,
  clearedBySync,
  modelRetryHelps,
  modelSkipped,
  syncFailureFor,
  syncModelFor,
  syncRetryHelps,
  type ShownSyncModel,
  type SyncFailure,
  syncScan,
} from "./scan-sync";
export {
  BODY_TWIN_LOADING,
  BODYLOOP_NO_SCANS,
  BODYLOOP_NO_MESH,
  SCAN_SYNC,
  SCAN_SYNC_AGAIN,
  SCAN_RESYNC,
  SCAN_SET_DEFAULT,
  SCAN_CLEAR_DEFAULT,
  SCAN_DEFAULT_TAG,
  SCAN_DEFAULT_FAILED,
  SCAN_AUTO_SYNC_STOPPED,
  scanAutoSyncing,
  BODY_VIEW_LOST,
  BODY_VIEW_RELOAD,
  DEMO_NEEDS_WEBGL,
  SCAN_NEEDS_WEBGL,
  TOOLBAR_PANEL,
  OVERLAYS_PANEL,
  PANEL_IDS,
} from "./body-twin-copy";
export {
  type BodyTwinSubject,
  type BodyTwinScan,
  type BodyTwinSnapshot,
  type BodyTwinPreview,
} from "./body-twin-types";
export {
  HIDDEN_NODE_NAMES,
  hideOverlayNodes,
  fitCameraToBox,
  AUTO_ROTATE_SPEED,
  AUTO_ROTATE_IDLE_MS,
  MIN_ZOOM_DISTANCE,
  MAX_ZOOM_DISTANCE,
  ZOOM_STEP,
} from "./scan-scene";

const DEMO_SEXES: readonly DemoSex[] = ["male", "female"];
const NO_MARKERS: ReturnType<typeof visibleMarkers> = [];
const NO_MEASURES: ReturnType<typeof visibleMeasures> = [];
const NO_SCANS: readonly BodyTwinScan[] = [];
const NO_SNAPSHOTS: readonly BodyTwinSnapshot[] = [];
const DEMO_PANEL_TABS: readonly PanelTab[] = ["parts", "biomarkers"];

/** Measured stature in metres from a snapshot's `body.height`, or null. */
export const snapshotStature = (
  properties: readonly VitronicPropertyRow[],
): number | null => {
  const row = properties.find((item) => item.path === "body.height" && item.unit === "m");
  return row && Number.isFinite(row.value) && row.value > 0 ? row.value : null;
};

type BodyModel = Readonly<{ kind: "scan" | "demo"; url: string | null }>;

/** Highlights set by a pick; a body or empty pick clears only these. */
const PICK_PREFIX = "pick:";

type BodyLoopAvatarProps = {
  readonly hero?: boolean;
  /**
   * Drawn in a chat answer's card: the long parts (Your day, the source credits) fold
   * closed under their headings, so the card stays short and the answer readable.
   */
  readonly inChat?: boolean;
  readonly background?: boolean;
  readonly preview?: BodyTwinPreview;
  /** Shown right under the stage row inline (#985): the page's kit cards. */
  /** Under the stage; gets the picked person's measured kit (null for the Demo or while loading). */
  readonly belowStage?: (measured: MeasuredKit | null) => ReactNode;
  readonly forceFallback?: boolean;
  /** Where each part of the twin's data comes from: in the Source fold at the panel's foot. */
  readonly sources?: ReactNode;
  /** Tells the page which subject is shown and what it has, for its sources. */
  readonly onContext?: (context: TwinContext) => void;
  /** The subject to start on instead of the default (the chat's `/twin` card passes the demo). */
  readonly initialSubjectId?: string;
  /** The Demo's synthetic person to start on instead of the first one. */
  readonly initialPersonRef?: string;
  readonly onSubjectChange?: (id: string) => void;
  readonly onDemoPersonChange?: (ref: string) => void;
  /** A chat `twin.body` view: what to light, and the depth to start at. Read once. */
  readonly initialFocus?: InitialFocus;
  /** The organ the page's address names: Organs opens with it lit and its card open, once. */
  readonly link?: TwinLink | null;
  /** A focus asked for after the viewer opened (a spoken answer); lit once per `at`. */
  readonly focusRequest?: FocusRequest;
  /** Opens the page's CT slices, with the organ lit here; absent where there are none. */
  readonly onSlices?: (organ: TwinFocusOrgan | null) => void;
  /** The view and organ to show as Slices closes; applied once per `at`. */
  readonly viewRequest?: BodyViewRequest;
  /** A tap on the body, as the HRA group and system it names; null when cleared. */
  readonly onPickPart?: (part: PickedPart | null) => void;
  /** False when the server knows BodyLoop is off: no subjects call, the demo only. */
  readonly bodyLoopConfigured?: boolean;
};

export type InitialFocus = Readonly<{
  id: string;
  label: string;
  highlights: Readonly<Record<AtlasScheme, Highlight>>;
  depth: number;
}>;

export type FocusRequest = Readonly<{ focus: InitialFocus; at: number }>;

export type PickedPart = Readonly<{ group: string | null; system: string | null }>;

/**
 * Tells globals.css how tall the pinned top is, so what is scrolled to stands
 * under it whatever the slider's lines wrap to.
 */
const measurePanelTop = (node: HTMLElement | null) => {
  const controls = node?.closest<HTMLElement>(".twin-workspace-controls");
  if (!node || !controls || typeof ResizeObserver === "undefined") return;
  const observer = new ResizeObserver(() => {
    // Hidden behind View (or the other way round) it has no height: the last one stands.
    if (node.offsetHeight > 0)
      controls.style.setProperty("--twin-panel-top", `${node.offsetHeight}px`);
  });
  observer.observe(node);
  return () => observer.disconnect();
};

/**
 * Inline beside the 3D view: the one panel. Body | Organs and the slider stay
 * at its top; the anatomy notices scroll with the tabs under them. Its own
 * component so a test reaches it without WebGL.
 */
export const TwinSidePanel = ({
  anatomy,
  notes,
  panel: { parts, ...panel },
  onPart,
  inControls = false,
  view,
}: Readonly<{
  /** Body | Organs and the slider: pinned, so never more than a few lines. */
  anatomy: ReactNode;
  /** The anatomy notices and the pieces' credits, under it. */
  notes?: ReactNode;
  panel: Omit<BodyPanelProps, "parts"> &
    Readonly<{ parts: Omit<PartsModel, "onSelect"> }>;
  /** A row of the Parts tab was picked, or let go (null). */
  onPart: (id: string | null) => void;
  inControls?: boolean;
  /** View, the panel's second face: shown in place of the tabs while open. */
  view?: ReactNode;
}>) => (
  // In Your Twin its boxes give way (`contents`), so the pinned group stays in sight down
  // the whole panel, past the tabs, and not only while they show.
  // While View is open it takes the panel's place in the normal flow, so the card grows
  // with it and nothing scrolls inside; the panel stays mounted, hidden (its open
  // tab kept), and comes back when View closes.
  <div
    className={cn(
      inControls ? "contents" : "twin-side-panel flex min-h-0 flex-col",
      view ? "max-h-none lg:max-h-none" : undefined,
    )}
  >
    <div
      hidden={view ? true : undefined}
      className={
        view
          ? undefined
          : cn(
              // In Your Twin the controls section around it is the panel's frame.
              inControls
                ? "contents"
                : "bg-card border-input flex min-h-0 flex-col gap-3 rounded-md border p-2",
            )
      }
    >
      <div ref={measurePanelTop} className="twin-panel-top shrink-0">
        {anatomy}
      </div>
      <div
        className={cn(
          // Nothing to say: no gap of its own either (it stays, so news is announced).
          "[&:not(:has(p))]:-mt-3",
          // In a chat card the panel's height is capped, so long notes scroll in place.
          inControls
            ? undefined
            : "lg:max-h-40 lg:shrink-0 lg:overflow-y-auto lg:overscroll-contain",
        )}
      >
        {notes}
      </div>
      <BodyPanel
        {...panel}
        parts={{ ...parts, onSelect: onPart }}
        className="min-h-0 border-0 p-0"
      />
    </div>
    {view ? (
      <div className="twin-view-over bg-card border-input rounded-md border p-2">
        {view}
      </div>
    ) : null}
  </div>
);

/** BodyLoop helper geometry that must not show inside the (glass) scan. */
export const BodyLoopAvatar = ({
  sources,
  hero = false,
  background = false,
  preview,
  forceFallback = false,
  onContext,
  initialSubjectId,
  initialPersonRef,
  onSubjectChange,
  onDemoPersonChange,
  initialFocus,
  link = null,
  focusRequest,
  onSlices,
  viewRequest,
  onPickPart,
  bodyLoopConfigured = true,
  belowStage,
  inChat = false,
}: BodyLoopAvatarProps) => {
  const [subjects, setSubjects] = useState<readonly BodyTwinSubject[]>(
    preview?.subjects ?? [],
  );
  const [scanLists, setScanLists] = useState<{
    subjectId: string;
    scans: readonly BodyTwinScan[];
    snapshots: readonly BodyTwinSnapshot[];
    error?: boolean;
    /** The lists came back 423: the vault locked, so an empty list is not "no scans". */
    locked?: boolean;
  } | null>(null);
  const [chosenSubjectId, setSubjectId] = useState(
    preview?.selectedSubjectId ?? initialSubjectId ?? "",
  );
  // Previews know their subjects up front; live, the list (or its failure) decides.
  const [subjectsReady, setSubjectsReady] = useState(preview !== undefined);
  // The people list failed: the demo stands in, and is not shared as a pick.
  const [subjectsFailed, setSubjectsFailed] = useState(false);
  const [demoSexPick, setDemoSexPick] = useState<DemoSexPick | null>(null);
  // Each "Try again" loads the people list once more.
  const [subjectsAttempt, setSubjectsAttempt] = useState(0);
  const [subjectsRetrying, setSubjectsRetrying] = useState(false);
  const subjectId = shownSubjectId({
    chosen: chosenSubjectId,
    ready: subjectsReady,
    failed: subjectsFailed,
    real: subjects,
  });
  const isDemo = isDemoSubject(subjectId);
  // The person shown is the person picked, even when nobody chose one yet
  // (Self, else the first scanned person, else the demo): Recap and Replay
  // follow it, so they never play your readings under someone else's body.
  useEffect(() => {
    const shared = subjectToShare(subjectId, preview !== undefined, subjectsFailed);
    if (shared !== null) onSubjectChange?.(shared);
  }, [onSubjectChange, preview, subjectId, subjectsFailed]);
  const currentLists = scanLists?.subjectId === subjectId ? scanLists : null;
  const loadingScanLists =
    preview === undefined && Boolean(subjectId) && !isDemo && !currentLists;
  const scans = preview?.scans ?? currentLists?.scans ?? NO_SCANS;
  const snapshots = preview?.snapshots ?? currentLists?.snapshots ?? NO_SNAPSHOTS;
  const [viatarId, setViatarId] = useState(
    preview?.selectedViatarId !== undefined ? String(preview.selectedViatarId) : "",
  );
  // Landmarks and the chosen row belong to the scan they were set for (see `scanKey`).
  const [landmarksChoice, setLandmarksChoice] = useState<ScanChoice<boolean>>(null);
  const [resetKey, setResetKey] = useState(0);
  const [overlays, setOverlays] = useState<OverlayToggles>(DEFAULT_OVERLAYS);
  const [wantRotate, setWantRotate] = useState(!hero);
  const [autoRotate, setAutoRotate] = useState(!hero);
  const [chosenRow, setChosenRow] = useState<ScanChoice<string | null>>(null);
  const [panel, onPanel] = useReducer(panelReducer, initialPanel);
  const onHover = useCallback((id: string | null) => onPanel({ type: "hover", id }), []);
  const [labelScreen, setLabelScreen] = useState<
    readonly { id: string; text: string; x: number; y: number }[]
  >([]);
  const [savingDefault, setSavingDefault] = useState(false);
  const [defaultError, setDefaultError] = useState(false);
  /** What came of the last delete, kept with its person: the scan itself is gone. */
  const [scanDeleted, setScanDeleted] = useState<Readonly<{
    subjectId: string;
    outcome: ScanDeleteOutcome;
  }> | null>(null);
  // A sync by hand: running (the buttons wait), and the last failure with the
  // person and scan it was for, shown only while both are on screen.
  const [syncing, setSyncing] = useState(false);
  /** A delete is counting down or running: no sync may save a scan under it. */
  const [deletingScan, setDeletingScan] = useState(false);
  const [syncFailure, setSyncFailure] = useState<ShownSyncFailure | null>(null);
  // A sync that saved the measurements but skipped the model, and why.
  const [syncModel, setSyncModel] = useState<ShownSyncModel | null>(null);
  // #613: scans the scanner lists that were never stored are fetched on open;
  // why the round stopped, if it did.
  const [autoSyncing, setAutoSyncing] = useState(0);
  const [autoSyncStopped, setAutoSyncStopped] = useState<SyncFailure | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  // Live vitals: on in the environment, off inline until asked (battery on an
  // 8 GB Air), never with reduced motion.
  const [inlineLiveMode, setInlineLiveMode] = useState<LiveVitalMode>(null);
  const [environmentLiveMode, setEnvironmentLiveMode] = useState<LiveVitalMode>("hr");
  const [heartOverride, setHeartOverride] = useState<{
    subjectId: string;
    personRef: string | null;
    bpm: number;
  } | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>(IDLE_STATUS);
  const [scanScene, setScanScene] = useState<Group | null>(null);
  // The female demo's CT reference view (s0859, option a), instead of the body and atlas.
  const [ctOn, setCtOn] = useState(false);
  const [ctScene, setCtScene] = useState<Group | null>(null);
  const [ctHeart, setCtHeart] = useState<Object3D | null>(null);
  const [ctFailed, setCtFailed] = useState(false);
  const onCtReady = useCallback(() => setCtFailed(false), []);
  const onCtError = useCallback(() => setCtFailed(true), []);
  const [modelLoad, setModelLoad] = useState<{
    url: string;
    status: "ready" | "error";
  } | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [glLost, setGlLost] = useState(false);
  const onGlLost = useCallback(() => setGlLost(true), []);
  const onGlFresh = useCallback(() => setGlLost(false), []);
  const idleRef = useRef<number | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [heartFocus, setHeartFocus] = useState<CameraFocusRequest | null>(null);
  const camera = useMemo(() => new PerspectiveCamera(40, 1, 0.01, 40), []);
  const anatomy = useAnatomyView(preview === undefined);
  const [particleDensity, setParticleDensity] = useState(0.5);
  const [particleStatus, setParticleStatus] = useState<GlucoseStatus>("idle");
  const [particleRetry, setParticleRetry] = useState(0);
  const onControls = useCallback((controls: OrbitControls | null) => {
    controlsRef.current = controls;
  }, []);
  const getControls = useCallback(() => controlsRef.current, []);
  const onModelError = useCallback(
    (url: string) => setModelLoad({ url, status: "error" }),
    [],
  );
  const onModelReady = useCallback(
    (url: string) => setModelLoad({ url, status: "ready" }),
    [],
  );
  // The body stands on the fixed dark stage (#985) in both themes, as in the
  // design deck, so it keeps the dark look whatever the page theme.
  const dark = true;
  const palette = useTwinPalette();
  const environment = useEnvironment();
  const { preset, followTime } = environment.state;
  const hour = useLocalHour(environment.active && preset === "outdoors" && followTime);
  const look = useMemo(
    () =>
      environment.active ? lookFor(preset, palette, followTime ? hour : null) : null,
    [environment.active, preset, palette, followTime, hour],
  );
  const light = look?.light ?? INLINE_LIGHT;
  const zoom = (direction: "in" | "out") => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (direction === "in") controls.dollyIn(ZOOM_STEP);
    else controls.dollyOut(ZOOM_STEP);
    onUserRotate();
  };

  useEffect(() => {
    if (preview !== undefined) return;
    let cancelled = false;
    void loadSubjects({
      bodyLoopConfigured,
      // A refused list (a locked vault, an error) is a failure, not "no people".
      fetchSubjects: () =>
        fetch("/api/vitronic/subjects").then((response) => {
          if (!response.ok) throw new Error(`subjects ${response.status}`);
          return response.json();
        }),
    })
      .then((rows) => {
        if (cancelled) return;
        setSubjectsFailed(false);
        setSubjectsRetrying(false);
        // No BodyLoop connection or no subjects: the demo subject still works.
        setSubjects(rows);
        setSubjectId((current) =>
          isDemoSubject(current) || rows.some(({ id }) => id === current)
            ? current
            : defaultSubjectId(rows),
        );
        setSubjectsReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        // The demo is shown, not chosen: the choice comes back on a retry.
        setSubjectsFailed(true);
        setSubjectsRetrying(false);
        setSubjectsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [preview, bodyLoopConfigured, subjectsAttempt]);

  const selectedSubject = subjects.find((row) => row.id === subjectId);
  const subjectKind: "scanner" | "file" =
    selectedSubject?.source === VITRONIC_SUBJECT_SOURCE_SCANNER ||
    selectedSubject?.isSelf === true
      ? "scanner"
      : "file";

  useEffect(() => {
    if (preview !== undefined || !subjectId || isDemoSubject(subjectId)) return;
    let cancelled = false;
    const loadLists = () =>
      Promise.all([
        fetch(`/api/vitronic/subjects/${subjectId}/scans`),
        fetch(`/api/vitronic/subjects/${subjectId}/snapshots`),
      ]).then(async ([scansResponse, snapshotsResponse]) => {
        // 423: the vault locked, so an empty list here would wrongly read as "no scans".
        const locked = scansResponse.status === 423 || snapshotsResponse.status === 423;
        const read = (response: Response): Promise<unknown> =>
          response.ok ? response.json() : Promise.resolve(null);
        const [scansBody, snapshotsBody] = await Promise.all([
          read(scansResponse),
          read(snapshotsResponse),
        ]);
        const validScans = isScansPayload(scansBody);
        const validSnapshots = isSnapshotsPayload(snapshotsBody);
        if (!locked && !validScans && !validSnapshots) {
          throw new Error(SCAN_LIST_ERROR);
        }
        const nextScans = validScans ? (scansBody.scans ?? NO_SCANS) : NO_SCANS;
        if (!cancelled) {
          setScanLists((current) => {
            const previous = current?.subjectId === subjectId ? current : null;
            return {
              subjectId,
              scans: validScans ? nextScans : (previous?.scans ?? NO_SCANS),
              snapshots: validSnapshots
                ? (snapshotsBody.snapshots ?? NO_SNAPSHOTS)
                : (previous?.snapshots ?? NO_SNAPSHOTS),
              error: !locked && (!validScans || !validSnapshots),
              locked,
            };
          });
        }
        return nextScans;
      });
    setAutoSyncing(0);
    setAutoSyncStopped(null);
    void loadLists()
      .then(async (listed) => {
        // Once per open: the lists read after the fetch do not start another round.
        // Only scanner subjects: a file subject has nothing on the scanner to fetch.
        const fresh =
          subjectKind === "scanner" ? scansToAutoSync(listed, Date.now()) : [];
        if (cancelled || fresh.length === 0) return;
        setAutoSyncing(fresh.length);
        // Stops at the first failure and never retries by itself (a refused token or a
        // changed certificate least of all); the reason is kept for the page.
        let stoppedBy: SyncFailure = "other";
        // A scan saved without its model says why, as a sync by hand does.
        let skipped: ShownSyncModel | null = null;
        const outcome = await autoSyncScans(
          fresh,
          (viatarId) =>
            syncScan(subjectId, viatarId).then((result) => {
              if (!result.ok) stoppedBy = result.reason;
              else if (modelSkipped(result.model))
                skipped ??= { subjectId, viatarId, model: result.model };
              return result.ok;
            }),
          () => cancelled,
        );
        if (cancelled) return;
        // A failure shown for a scan this round has now fetched is over; a note about a
        // skipped model gives way only to a model saved this time.
        setSyncFailure((shown) => clearedBySync(shown, subjectId, outcome.synced));
        setSyncModel(
          (shown) => skipped ?? clearedBySync(shown, subjectId, outcome.synced),
        );
        if (outcome.synced.length > 0) await loadLists();
        if (cancelled) return;
        setAutoSyncing(0);
        setAutoSyncStopped(outcome.stopped ? stoppedBy : null);
      })
      .catch(() => {
        if (cancelled) return;
        setAutoSyncing(0);
        setScanLists((current) => ({
          subjectId,
          scans: current?.subjectId === subjectId ? current.scans : NO_SCANS,
          snapshots: current?.subjectId === subjectId ? current.snapshots : NO_SNAPSHOTS,
          error: true,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [preview, subjectId, subjectKind]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const reduced = media.matches;
      const rotateByDefault = !hero && initialAutoRotate(reduced);
      setReducedMotion(reduced);
      setWantRotate(rotateByDefault);
      setAutoRotate(rotateByDefault);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [hero]);

  const onUserRotate = useCallback(() => {
    setHeartFocus(null);
    setAutoRotate(false);
    if (idleRef.current) window.clearTimeout(idleRef.current);
    if (!wantRotate) return;
    idleRef.current = window.setTimeout(() => {
      setAutoRotate(true);
    }, AUTO_ROTATE_IDLE_MS);
  }, [wantRotate]);
  const onHeartFocus = useCallback((box: Box3) => {
    if (idleRef.current) window.clearTimeout(idleRef.current);
    setWantRotate(false);
    setAutoRotate(false);
    setHeartFocus({ kind: "heart", box });
  }, []);
  const resetView = useCallback(() => {
    if (idleRef.current) window.clearTimeout(idleRef.current);
    setWantRotate(false);
    setAutoRotate(false);
    const shownScene = ctScene ?? scanScene;
    if (shownScene) {
      setHeartFocus({ kind: "body", box: new Box3().setFromObject(shownScene) });
    } else {
      setHeartFocus(null);
      setResetKey((value) => value + 1);
    }
  }, [scanScene, ctScene]);

  const listedScans = useMemo(
    () => orderScans(mergeScanRows(scans, snapshots, subjectKind)),
    [scans, snapshots, subjectKind],
  );
  const pinnedViatarId = selectedSubject?.defaultViatarId ?? null;
  const shownViatarId =
    viatarId !== ""
      ? viatarId
      : String(pickDefaultScan(listedScans, pinnedViatarId) ?? "");

  const selectedViatar = Number.parseInt(shownViatarId, 10);
  const selectedScan = listedScans.find((row) => row.viatarId === selectedViatar);
  const snapshot = snapshots.find((row) => row.viatarId === selectedViatar);
  // Each scan opens without landmarks and with no row chosen, whatever the last one had.
  const scanKey = `${subjectId}:${snapshot?.id ?? ""}`;
  const showLandmarks = choiceFor(landmarksChoice, scanKey, LANDMARKS_START);
  const highlightId = choiceFor(chosenRow, scanKey, null);
  const setHighlightId = useCallback(
    (id: string | null) => setChosenRow({ scan: scanKey, value: id }),
    [scanKey],
  );
  const scanState = selectedScan
    ? selectedScan.incomplete
      ? "incomplete"
      : selectedScan.synced
        ? "complete"
        : "missing"
    : snapshot
      ? "incomplete"
      : "missing";
  const scannerActions =
    preview === undefined &&
    subjectKind === "scanner" &&
    subjectId.length > 0 &&
    shownViatarId.length > 0;
  const isPinned = selectedScan !== undefined && selectedScan.viatarId === pinnedViatarId;
  const defaultActions =
    subjectId.length > 0 &&
    selectedScan !== undefined &&
    (isPinned || selectedScan.synced);
  const deleteAction =
    preview === undefined && subjectId.length > 0 && snapshot !== undefined;

  // After a sync or an import: the subject's scans and snapshots read again.
  const reloadScanLists = async (forSubject: string) => {
    const lists = await Promise.all([
      fetch(`/api/vitronic/subjects/${forSubject}/snapshots`),
      fetch(`/api/vitronic/subjects/${forSubject}/scans`),
    ]).catch(() => null);
    if (!lists) {
      // The reload failed outright: the lists on screen may be stale, so say so.
      setScanLists((current) =>
        current?.subjectId === forSubject ? { ...current, error: true } : current,
      );
      return;
    }
    const [snaps, scanList] = lists;
    const snapBody: unknown = snaps.ok ? await snaps.json().catch(() => null) : null;
    const scanBody: unknown = scanList.ok
      ? await scanList.json().catch(() => null)
      : null;
    setScanLists((current) =>
      current?.subjectId === forSubject
        ? {
            ...current,
            scans: isScansPayload(scanBody)
              ? (scanBody.scans ?? NO_SCANS)
              : current.scans,
            snapshots: isSnapshotsPayload(snapBody)
              ? (snapBody.snapshots ?? NO_SNAPSHOTS)
              : current.snapshots,
            error: !isScansPayload(scanBody) || !isSnapshotsPayload(snapBody),
          }
        : current,
    );
  };

  const saveDefault = (next: number | null) => {
    setSavingDefault(true);
    setDefaultError(false);
    void fetch(`/api/vitronic/subjects/${subjectId}/default`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ viatarId: next }),
    })
      .then((response) => {
        if (!response.ok) {
          setDefaultError(true);
          return;
        }
        setSubjects((rows) =>
          rows.map((row) =>
            row.id === subjectId ? { ...row, defaultViatarId: next } : row,
          ),
        );
        if (next !== null) setViatarId(String(next));
      })
      .catch(() => setDefaultError(true))
      .finally(() => setSavingDefault(false));
  };
  // The person on screen now, read when a slow sync answers.
  const shownSubject = useRef(subjectId);
  useEffect(() => {
    shownSubject.current = subjectId;
  }, [subjectId]);
  const syncNow = () => {
    const forSubject = subjectId;
    const forScan = selectedViatar;
    setSyncing(true);
    setSyncFailure(null);
    setSyncModel(null);
    setScanDeleted(null);
    void syncScan(forSubject, forScan)
      .then((result) => {
        if (!result.ok) {
          setSyncFailure({
            subjectId: forSubject,
            viatarId: forScan,
            reason: result.reason,
          });
          return;
        }
        if (modelSkipped(result.model))
          setSyncModel({ subjectId: forSubject, viatarId: forScan, model: result.model });
        if (shownSubject.current === forSubject) void reloadScanLists(forSubject);
      })
      .finally(() => setSyncing(false));
  };
  // Delete goes with its scan: once the lists are read again, the picker takes the focus.
  const scanPicker = useRef<HTMLSelectElement>(null);
  const focusPicker = useRef(false);
  useEffect(() => {
    if (!focusPicker.current) return;
    focusPicker.current = false;
    focusIfFree(scanPicker.current);
  }, [snapshots]);
  const onScanDeleted = (
    forSubject: string,
    forScan: number,
    outcome: ScanDeleteOutcome,
  ) => {
    setScanDeleted({ subjectId: forSubject, outcome });
    if (!outcome.gone) return;
    setSubjects((rows) =>
      rows.map((row) =>
        row.id === forSubject && row.defaultViatarId === forScan
          ? { ...row, defaultViatarId: null }
          : row,
      ),
    );
    if (shownSubject.current !== forSubject) return;
    setViatarId((current) => (current === String(forScan) ? "" : current));
    focusPicker.current = true;
    void reloadScanLists(forSubject);
  };
  const shownSyncFailure = syncFailureFor(syncFailure, subjectId, selectedViatar);
  const shownSyncModel = syncModelFor(syncModel, subjectId, selectedViatar);
  const syncLabel =
    scanState === "complete"
      ? SCAN_RESYNC
      : scanState === "incomplete"
        ? SCAN_SYNC_AGAIN
        : SCAN_SYNC;
  const properties = snapshot?.properties ?? [];
  const geometry = parseSnapshotGeometry(snapshot ?? {});
  const shownMarkers = visibleMarkers(geometry.markers, overlays);
  const shownMeasures = visibleMeasures(geometry.measures, overlays);
  const readyMesh = snapshot?.hasAvatar === true;
  const webgl = useWebglAvailable();
  const showWebgl = !forceFallback && webgl;
  const waitingForScan = loadingScanLists || (!readyMesh && autoSyncing > 0);
  // With a canvas the panel sits in its rail; without one it stands alone.
  const panelInRail = showWebgl && readyMesh;
  const biomarkerSubject = isDemo ? "demo" : selectedSubject?.isSelf ? "self" : "other";
  const [vitalsRefresh, setVitalsRefresh] = useState(0);
  const biomarkers = useBiomarkerTab({
    subject: biomarkerSubject,
    enabled: preview === undefined,
    anatomy: anatomy.state,
    dispatch: anatomy.dispatch,
    initialPersonRef,
    onPersonChange: onDemoPersonChange,
    subjectId: selectedSubject?.id ?? null,
    refreshKey: vitalsRefresh,
  });
  // #52: the twin can follow a wearable day; a toolbar clip stops following.
  const dayMotion = useDayMotion({
    subject: biomarkerSubject,
    personRef: biomarkers.personRef,
    personLabel:
      biomarkers.people.find((person) => person.ref === biomarkers.personRef)?.label ??
      "",
    enabled: preview === undefined,
  });
  const { onFollow: setFollowDay } = dayMotion;
  // "Show me my day": the Demo person's day as beats, or the illustrative mock day.
  const myDay = useMyDay({
    personRef: biomarkers.personRef,
    enabled: preview === undefined && biomarkerSubject === "demo",
  });
  const motion = useBodyMotion(scanScene, reducedMotion, isDemo ? "demo" : "scan", {
    plan: dayMotion.plan,
    lines: dayMotion.lines,
    onManual: () => setFollowDay(false),
  });
  // The Demo body follows the synthetic person's stored sex unless picked by hand.
  const personSex =
    biomarkers.people.find((person) => person.ref === biomarkers.personRef)?.sex ?? null;
  const demoSex = demoBodySex(demoSexPick, biomarkers.personRef, personSex);
  // The atlas follows the body's sex where it is known; a scan's is not.
  const bodySex: BodySex | null = isDemo ? demoSex : null;
  const { dispatch: anatomyDispatch } = anatomy;
  useEffect(() => {
    anatomyDispatch({ type: "bodySex", sex: bodySex });
  }, [anatomyDispatch, bodySex]);
  // Your Day picks its organ atlas from the same body (#1064).
  useTwinHeroBodySex(bodySex);
  // The toolbar and the overlays fold away; inline the choice is remembered per viewer.
  // View controls start closed on every visit and width; a press opens them
  // for this visit only, so the panel keeps its size and the slider in view.
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const toggleToolbar = useCallback(() => setToolbarOpen((open) => !open), []);
  // View, the panel's second face (redesign step 2): closed on every visit, never opened by
  // itself; on close focus goes back to the View button on the picture.
  const [viewOpen, setViewOpen] = useState(false);
  // In a chat card: Your day and the source credits, each folded closed at first.
  const [chatFold, setChatFold] = useState({ day: false, source: false });
  const viewButtonRef = useRef<HTMLButtonElement>(null);
  const viewFaceId = useId();
  const closeView = useCallback(() => {
    setViewOpen(false);
    viewButtonRef.current?.focus();
  }, []);
  // Which of Live, Movement and Anatomy are open: kept while the page is open.
  const [viewSections, setViewSections] = useState<ReadonlySet<ViewSection>>(
    () => new Set(),
  );
  const toggleViewSection = useCallback(
    (section: ViewSection) =>
      setViewSections((now) => {
        const next = new Set(now);
        if (next.has(section)) next.delete(section);
        else next.add(section);
        return next;
      }),
    [],
  );
  // Below lg View is a docked sheet from the bottom; from lg the panel itself turns.
  const belowLg = useBelowLg();
  // In Your Twin the panel is the controls section around this viewer: while View is open
  // everything else in it hides (globals.css) and View is drawn there. The section keeps
  // its height, so nothing jumps, and its scroll comes back when View closes.
  const [panelAnchor, setPanelAnchor] = useState<HTMLSpanElement | null>(null);
  const [turnedPanel, setTurnedPanel] = useState<HTMLElement | null>(null);
  const placement = viewPlacement({
    open: viewOpen,
    hero,
    belowLg,
    fullScreen: environment.active,
    background,
  });
  const turnPanel = placement === "turn";
  useLayoutEffect(() => {
    const section = turnPanel
      ? panelAnchor?.closest<HTMLElement>(".twin-workspace-controls")
      : null;
    if (!section) return;
    const scrolled = section.scrollTop;
    section.style.minHeight = `${section.offsetHeight}px`;
    section.dataset.viewOpen = "";
    section.scrollTop = 0;
    setTurnedPanel(section);
    return () => {
      delete section.dataset.viewOpen;
      section.style.minHeight = "";
      section.scrollTop = scrolled;
      setTurnedPanel(null);
    };
  }, [turnPanel, panelAnchor]);
  const [overlaysOpen, toggleOverlays] = usePanelOpen(PANEL_IDS.overlays);
  const sourcePanel = usePanelOpen(PANEL_IDS.sources, false);
  // G3b: a tap on the body picks a part, lights it and opens its card.
  const [picked, setPicked] = useState<Picked | null>(null);
  // On the body page (not a chat card, where several bodies may stand): R puts the body
  // back, as "Back to the start" says, and Escape anywhere turns the panel back from View
  // once whatever is on top (a dialog, popover, the part card) has had it.
  const pickShown = picked !== null;
  // Behind Twin Replay (background) the body stays mounted out of sight: no keys, no View.
  // The pick is cleared through closePickRef: closeCard is made further down.
  const closePickRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!hero || background) return;
    const onKey = (event: KeyboardEvent) => {
      const target = keyTarget(event.target);
      if (isResetKey(event, target)) {
        resetView();
        return;
      }
      const action = viewEscapeAction(event, target, {
        pickShown,
        viewOpen,
        peekOpen: document.querySelector(".shell-peek") !== null,
      });
      if (action === "none") return;
      event.preventDefault();
      if (action === "clear-pick") closePickRef.current();
      else closeView();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hero, background, viewOpen, pickShown, resetView, closeView]);
  // In a chat card (View over the panel) Escape closes View from the picture, what is under
  // it and the side panel, the Body | Organs part above View included; only while View is
  // open and the focus is there, so Escape elsewhere in the chat stays the chat's own.
  useEffect(() => {
    if (placement !== "over") return;
    const card = document
      .getElementById(viewFaceId)
      ?.closest(".compare-view-body, .twin-view-grid");
    return card ? closeOnCardEscape(card, closeView) : undefined;
  }, [placement, viewFaceId, closeView]);
  // A person or scan without a model has no picture and so no View button, and Twin
  // Replay hides this one: View starts closed again.
  const shownSnapshotId = snapshot?.id ?? null;
  useEffect(() => {
    setViewOpen(false);
  }, [subjectId, shownSnapshotId, background]);
  const [anchorStore] = useState(createAnchorStore);
  const scheme = ATLASES[anatomy.state.atlasId].scheme;
  const pickLit = anatomy.state.highlightFrom?.id.startsWith(PICK_PREFIX) === true;
  const onPick = useCallback(
    (next: Picked | null) => {
      // View covers the panel: a tap on the bare body would open a card nobody sees.
      if (next && next.target.kind !== "part" && viewOpen && !environment.active) return;
      setHeartFocus(null);
      setPicked(next);
      if (next && !environment.active) {
        // The card is in the panel's Parts tab, which lies behind View while View is open.
        setViewOpen(false);
        onPanel({ type: "tab", tab: "parts" });
      }
      onPickPart?.(
        next?.target.kind === "part"
          ? { group: next.target.group, system: next.target.system }
          : null,
      );
      const lit = next ? pickHighlight(next.target) : null;
      if (!next || next.target.kind !== "part" || !lit) {
        // The body outline or empty sky replaces a pick; its glow goes with it.
        if (pickLit) anatomyDispatch({ type: "highlight", highlight: null });
        return;
      }
      const highlights = pickHighlights(next.target, scheme);
      anatomyDispatch({
        type: "highlight",
        highlight: lit,
        from: {
          id: `${PICK_PREFIX}${highlightValue(lit)}`,
          label: pickedLabel(next.target.label),
          highlights,
        },
      });
    },
    [scheme, anatomyDispatch, pickLit, onPickPart, environment.active, viewOpen],
  );
  // A chat view's focus is lit once, at its depth; after that the viewer is the person's.
  const lightFocus = useCallback(
    (focus: InitialFocus) => {
      anatomyDispatch({ type: "depth", depth: focus.depth });
      anatomyDispatch({
        type: "highlight",
        highlight: focus.highlights[scheme],
        from: {
          id: `chat:${focus.id}`,
          label: `From chat: ${focus.label}`,
          highlights: focus.highlights,
        },
      });
    },
    [scheme, anatomyDispatch],
  );
  const focusApplied = useRef(false);
  useEffect(() => {
    if (initialFocus === undefined || focusApplied.current) return;
    focusApplied.current = true;
    lightFocus(initialFocus);
  }, [initialFocus, lightFocus]);
  // A pressed beat turns the twin to its organ at its layer; letting go clears
  // only a beat's glow, never a pick or a Biomarkers row.
  const dayFocus = myDay.focus;
  const dayLit = anatomy.state.highlightFrom?.id.startsWith(BEAT_FOCUS_PREFIX) === true;
  const dayApplied = useRef<string | null>(null);
  const { onBeat: letBeatGo } = myDay;
  useEffect(() => {
    const move = beatFocusMove(dayFocus?.id ?? null, dayApplied.current, dayLit);
    if (dayFocus === null) dayApplied.current = null;
    if (move === "clear") anatomyDispatch({ type: "highlight", highlight: null });
    // A pick or a Biomarkers row took the twin over: the beat lets go with it.
    if (move === "let-go") letBeatGo(null);
    if (move !== "apply" || dayFocus === null) return;
    dayApplied.current = dayFocus.id;
    anatomyDispatch({ type: "depth", depth: dayFocus.depth });
    anatomyDispatch({
      type: "highlight",
      highlight: dayFocus.highlights[scheme],
      from: {
        id: dayFocus.id,
        label: `${DAY_FOCUS_FROM}${dayFocus.label}`,
        highlights: dayFocus.highlights,
      },
    });
  }, [dayFocus, dayLit, scheme, anatomyDispatch, letBeatGo]);
  // A later request is lit once each; the person's own changes stay until the next.
  const requestApplied = useRef<number | null>(null);
  useEffect(() => {
    if (focusRequest === undefined || requestApplied.current === focusRequest.at) return;
    requestApplied.current = focusRequest.at;
    lightFocus(focusRequest.focus);
  }, [focusRequest, lightFocus]);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const [viewNode, setViewNode] = useState<HTMLDivElement | null>(null);
  const setView = useCallback((node: HTMLDivElement | null) => {
    viewRef.current = node;
    setViewNode(node);
  }, []);
  const wheelHint = useWheelGate(viewNode, environment.active);
  // Entering or leaving, however it happens (button, Esc, full screen dropped),
  // re-frames the body: the inline view may have been zoomed, the environment walked.
  const wasActiveRef = useRef(environment.active);
  useEffect(() => {
    if (wasActiveRef.current === environment.active) return;
    wasActiveRef.current = environment.active;
    setResetKey((value) => value + 1);
    // Until full screen gets its own bar (step 2, PR 3), it opens with its controls showing,
    // as on main, and focus on Exit; View starts closed again on the way back, and focus
    // returns to the View button.
    const next = onFullScreenChange(environment.active);
    setViewOpen(next.viewOpen);
    setToolbarOpen(next.toolbarOpen);
    requestAnimationFrame(() =>
      (next.focus === "exit" ? environment.buttonRef : viewButtonRef).current?.focus(),
    );
  }, [environment.active, environment.buttonRef]);
  const { clearHighlight: clearPickedHeart, resetView: resetPickedHeart } =
    heartPickDismissal(picked, pickLit, environment.active);
  // Return keyboard focus on every close, but reframe only an inline heart pick.
  const closeCard = useCallback(() => {
    setPicked(null);
    if (clearPickedHeart) anatomyDispatch({ type: "highlight", highlight: null });
    if (resetPickedHeart) resetView();
    viewRef.current?.focus();
  }, [anatomyDispatch, clearPickedHeart, resetPickedHeart, resetView]);
  useEffect(() => {
    closePickRef.current = closeCard;
  }, [closeCard]);
  const { live: measuredVitals } = biomarkers;
  // Night playback replaces the newest readings while it is open, inline only.
  const night = useNightPlayback(biomarkerSubject, reducedMotion);
  const liveMode = environment.active ? environmentLiveMode : inlineLiveMode;
  const nightSynthetic = nightPlaybackFor(biomarkerSubject) === "synthetic";
  const playing = nightSynthetic && night.open && !environment.active;
  const liveVitals = playing ? night.vitals : measuredVitals;
  const currentOverride =
    heartOverride?.subjectId === subjectId &&
    heartOverride.personRef === (isDemo ? biomarkers.personRef : null)
      ? heartOverride.bpm
      : null;
  const animationHeart = heartAnimationRate(
    liveVitals.heart?.perMinute ?? null,
    currentOverride,
    playing,
  );
  const liveOn =
    !background &&
    !reducedMotion &&
    liveMode !== "glucose" &&
    (playing || liveMode === "hr");
  // Heart chambers (#53): on by default with live vitals, remembered per viewer.
  // BodyParts3D uses tagged heart structures and a delayed vessel-surface pulse.
  const [chambersWanted, toggleChambers] = usePanelOpen(PANEL_IDS.heartChambers);
  const chambersAvailable = liveOn && liveVitals.heart !== null;
  const heartRhythm = useMemo(
    () => heartRhythmOf(biomarkers.rhythm ?? { kind: "measured" }),
    [biomarkers.rhythm],
  );
  const chambers = useMemo(
    () => ({ on: chambersWanted, pattern: heartRhythm.pattern }),
    [chambersWanted, heartRhythm.pattern],
  );
  const setLiveMode = environment.active ? setEnvironmentLiveMode : setInlineLiveMode;
  const { onOpen: setNightOpen } = night;
  const selectLiveMode = (mode: LiveVitalMode) => {
    setLiveMode(mode);
    if (mode !== "hr") setNightOpen(false);
    if (mode !== null) anatomyDispatch({ type: "depth", depth: 3 });
  };
  // Primitives only, so the page hears about a change once, not on every render.
  const contextScans = listedScans.length;
  const contextValues = biomarkers.rows.filter((row) => row.value !== null).length;
  const measured = useMemo(
    () =>
      biomarkerSubject === "demo" || biomarkers.metrics === null
        ? null
        : measuredKit(biomarkers.metrics),
    [biomarkerSubject, biomarkers.metrics],
  );
  const contextLive =
    measuredVitals.heart !== null ||
    measuredVitals.breath !== null ||
    measuredVitals.hrvBelow !== null ||
    (measured !== null && hasMeasured(measured));
  const contextStatus = biomarkers.status;
  useEffect(() => {
    if (!subjectsReady || !onContext) return;
    onContext({
      subject: biomarkerSubject,
      scans: contextScans,
      biomarkerValues: contextValues,
      biomarkersStatus: contextStatus,
      liveVitals: contextLive,
    });
  }, [
    subjectsReady,
    onContext,
    biomarkerSubject,
    contextScans,
    contextValues,
    contextStatus,
    contextLive,
  ]);
  const linked = useMemo(
    () => (picked ? linkedRows(picked.target, biomarkers.rows, scheme) : []),
    [picked, biomarkers.rows, scheme],
  );
  // HRA parts carry a group key; BodyParts3D parts have none, so they get no line.
  const pickedGroup = picked?.target.kind === "part" ? picked.target.group : null;
  const pickedOrgan =
    biomarkers.organs.find((status) => status.organ === pickedGroup) ?? null;
  // A card describes one part of one body on one atlas; any of those changing closes it.
  const bodyKey = isDemo ? `demo:${demoSex}` : `scan:${shownViatarId}`;
  useEffect(() => {
    setPicked(null);
    setHeartFocus(null);
  }, [environment.active, anatomy.state.atlasId, bodyKey]);
  // Another subject or scan starts with an empty search; the chosen tab stays.
  useEffect(() => {
    onPanel({ type: "query", query: "" });
  }, [subjectId, bodyKey]);
  // A part a toggle or the slider has hidden has no card either.
  const { targetDepth, layers: shownLayers, hiddenSystems, hiddenGroups } = anatomy.state;
  const pickedShown =
    picked === null ||
    pickVisible(picked.target, targetDepth, shownLayers, hiddenSystems, hiddenGroups);
  useEffect(() => {
    if (pickedShown) return;
    setPicked(null);
    if (clearPickedHeart) anatomyDispatch({ type: "highlight", highlight: null });
  }, [anatomyDispatch, clearPickedHeart, pickedShown]);
  // The biomarker catalogue counts too: a subject with no scan rows still gets it.
  const hasPanelRows =
    properties.length +
      geometry.markers.length +
      geometry.measures.length +
      biomarkers.rows.length >
    0;
  const scanPanel: BodyPanelProps = {
    properties,
    markers: shownMarkers,
    measures: shownMeasures,
    selectedId: highlightId,
    onSelect: setHighlightId,
    biomarkers,
    panel,
    onPanel,
  };
  const scanMeta = selectedScan
    ? [
        selectedScan.crtime ? selectedScan.crtime.slice(0, 10) : null,
        `scan ${selectedScan.viatarId}`,
        selectedScan.presetName ?? snapshot?.presetName,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  // Taking the twin apart on one slider (#935), offered with the organs on
  // any atlas: the pieces are fitted to HRA, so on another atlas the first
  // move borrows the HRA atlas for this body's sex, and back at 0 the chosen
  // atlas returns. The Body view, a moving body or "Fit atlas to body" puts
  // it back together.
  const [takeApart] = useState(createTakeApartStore);
  const onHra = anatomy.state.atlasId === "hra-m" || anatomy.state.atlasId === "hra-f";
  const apartAtlas: "hra-m" | "hra-f" = onHra
    ? (anatomy.state.atlasId as "hra-m" | "hra-f")
    : bodySex === "female"
      ? "hra-f"
      : "hra-m";
  // The atlas to return to at 0, and whether it had been chosen, while HRA is borrowed.
  const [apartBorrowed, setApartBorrowed] = useState<ApartBorrow | null>(null);
  // Once offered, the slider stays while an atlas loads (borrowed, returned or
  // reloaded), so the panel and the stage never change layout under it.
  const [apartSeen, setApartSeen] = useState(false);
  const loadReady = anatomy.state.load.kind === "ready";
  // Back from Slices: the view asked for, with the organ picked there lit. The same organ
  // as before keeps its card, its glow and whatever else the reader had open.
  const bodyOrgan = litOrgan(
    anatomy.state.highlightFrom?.highlights.hra ?? anatomy.state.highlight,
  );
  const viewApplied = useRef<number | null>(null);
  useEffect(() => {
    if (viewRequest === undefined || viewApplied.current === viewRequest.at) return;
    viewApplied.current = viewRequest.at;
    const { view, organ } = viewRequest;
    if (organ !== bodyOrgan) {
      setPicked(null);
      const highlights = organ === null ? null : focusHighlights(organ);
      const lit = highlights?.[scheme] ?? null;
      anatomyDispatch({
        type: "highlight",
        highlight: lit,
        from:
          organ === null || highlights === null || lit === null
            ? undefined
            : {
                // A pick like any other: a tap beside the organs lets it go.
                id: `${PICK_PREFIX}${highlightValue(lit)}`,
                label: pickedLabel(twinFocus(organ).label),
                highlights,
              },
      });
    }
    anatomyDispatch({ type: "depth", depth: view === "organs" ? ORGANS_STOP : 0 });
    const atlasId = atlasForOrgan(anatomy.state, organ, apartAtlas);
    // The organ's choice, not the reader's; the pick moves over with the atlas.
    if (view === "organs" && atlasId !== null) {
      anatomyDispatch({ type: "atlas", atlasId, chosen: false });
    }
  }, [viewRequest, bodyOrgan, scheme, anatomy.state, apartAtlas, anatomyDispatch]);
  const apartMissing = takeApartMissing(anatomy.state.installed, apartAtlas);
  const apartOffered =
    (loadReady ||
      apartBorrowed !== null ||
      (apartSeen && anatomy.state.load.kind !== "error")) &&
    anatomy.state.targetDepth >= 1.5 &&
    !anatomy.state.fitAtlas &&
    motion.clip === null;
  useEffect(() => {
    if (apartOffered) setApartSeen(true);
  }, [apartOffered]);
  // The pieces show once HRA itself is ready.
  const apartAvailable = apartOffered && onHra && anatomy.state.load.kind === "ready";
  const { atlasId: shownAtlas, atlasChosen } = anatomy.state;
  useEffect(
    () =>
      takeApart.subscribe(() => {
        const step = apartAtlasStep({
          t: takeApart.get().t,
          shown: shownAtlas,
          chosen: atlasChosen,
          hra: apartAtlas,
          missing: apartMissing !== null,
          borrowed: apartBorrowed,
        });
        if (!step) return;
        if (step.kind === "borrow") {
          setApartBorrowed(step.keep);
          takeApart.set({ status: "loading" });
          anatomyDispatch({ type: "atlas", atlasId: step.atlasId, chosen: atlasChosen });
        } else {
          setApartBorrowed(null);
          anatomyDispatch({ type: "atlas", atlasId: step.atlasId, chosen: step.chosen });
        }
      }),
    [
      takeApart,
      apartMissing,
      apartBorrowed,
      shownAtlas,
      atlasChosen,
      apartAtlas,
      anatomyDispatch,
    ],
  );
  const apartView = useSyncExternalStore(
    takeApart.subscribe,
    () => apartViewOf(takeApart.get()),
    () => "whole",
  );
  const apartOn = apartAvailable && apartView !== "whole";
  // The scan's markers hide only once the pieces stand in for it: while they
  // load, or if they fail, the whole scan still shows with its markers.
  const apartStatus = useSyncExternalStore(
    takeApart.subscribe,
    () => takeApart.get().status,
    () => "idle" as const,
  );
  const apartShown = apartOn && apartStatus === "ready";
  useEffect(() => {
    if (!apartOffered || apartMissing) takeApart.set({ t: 0 });
  }, [apartOffered, apartMissing, takeApart]);
  // Each stop is framed whole; back to the body, it frames the body again.
  const apartFramed = useRef("whole");
  // Where the camera was before the twin came apart: back at 0 it returns there exactly.
  const apartFrom = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  useEffect(() => {
    const view = apartOn ? apartView : "whole";
    if (view === apartFramed.current) return;
    const leaving = apartFramed.current === "whole";
    apartFramed.current = view;
    const live = getControls();
    if (leaving && live)
      apartFrom.current = {
        position: camera.position.clone(),
        target: live.target.clone(),
      };
    // The layers and the grid are far wider than a body: let the camera step back for them.
    const controls = getControls();
    if (controls)
      Object.assign(controls, {
        maxDistance: view === "whole" ? MAX_ZOOM_DISTANCE : 4 * MAX_ZOOM_DISTANCE,
      });
    const frames = takeApart.get().frames;
    const shownScene = ctScene ?? scanScene;
    const box =
      view !== "whole" && frames
        ? frames[view.split(/[:#]/)[0] as keyof typeof frames].clone()
        : shownScene
          ? new Box3().setFromObject(shownScene)
          : null;
    if (!box) return;
    if (idleRef.current) window.clearTimeout(idleRef.current);
    setWantRotate(false);
    setAutoRotate(false);
    if (view === "whole") {
      setHeartFocus({ kind: "body", box, pose: apartFrom.current ?? undefined });
      apartFrom.current = null;
    } else setHeartFocus({ kind: "whole", box });
  }, [apartOn, apartView, ctScene, scanScene, takeApart, getControls, camera]);
  // An address that names an organ (twin-link.ts) opens Organs at once, and the organ's
  // card as soon as it is loaded for this body. After the effects above, which close a
  // card when the body or the atlas changes.
  const [linkOrgan, setLinkOrgan] = useState<TwinFocusOrgan | null>(null);
  // The same for the CT reference view: the organ to turn to, and whether it is open yet.
  const [linkCt, setLinkCt] = useState<{
    organ: TwinFocusOrgan;
    opened: boolean;
  } | null>(null);
  // The organ link stands in for one to the CT reference, which is not installed here.
  const linkForCt = useRef(false);
  const linkRead = useRef<string | null>(null);
  // Whose body it opens on: another one picked meanwhile is not the link's.
  const linkSubject = useRef<string | null>(null);
  const { clearManual: stopMovement } = motion;
  useEffect(() => {
    // Kept when the address has none, so Back to it does not open the organ again.
    const href = link ? twinLinkHref(link) : null;
    if (link === null || linkRead.current === href) return;
    linkRead.current = href;
    linkSubject.current = link.demo ? DEMO_SUBJECT_ID : null;
    // The demo body, for this visit. Not saved, but shared: Twin Recap and Twin Replay
    // show it too, until someone else is picked.
    if (link.demo) setSubjectId(DEMO_SUBJECT_ID);
    setPicked(null);
    setCtOn(false);
    setViewOpen(false);
    onPanel({ type: "tab", tab: "parts" });
    onPanel({ type: "query", query: "" });
    takeApart.set({ t: 0 });
    // A moving body shows no organs: whatever plays stops first.
    stopMovement();
    setFollowDay(false);
    anatomyDispatch({ type: "highlight", highlight: null });
    linkForCt.current = false;
    // The CT reference opens over Body, so the atlas is not loaded for nothing.
    anatomyDispatch({ type: "depth", depth: link.ct ? 0 : focusDepth(link.organ) });
    setLinkOrgan(link.ct ? null : link.organ);
    setLinkCt(link.ct ? { organ: link.organ, opened: false } : null);
  }, [link, takeApart, stopMovement, setFollowDay, anatomyDispatch]);
  const { load: linkLoad, highlight: linkLit, highlightFrom: linkRow } = anatomy.state;
  const linkSettled =
    subjectsReady &&
    anatomy.rigged !== null &&
    anatomy.state.bodySex === bodySex &&
    (!isDemo || biomarkers.status !== "loading");
  // The HRA atlas the take-apart slider would borrow for this body, when it is here.
  const organAtlas = onHra
    ? "shown"
    : anatomy.state.installed?.[apartAtlas] === true
      ? "here"
      : "missing";
  const linkGone = linkTaken({
    lit: picked !== null || linkLit !== null || linkRow !== null,
    viewOpen,
    tab: panel.tab,
    query: panel.query,
    moving: motion.clip !== null,
    apart: apartView !== "whole",
    otherAtlasChosen: atlasChosen && !onHra,
  });
  useEffect(() => {
    if (linkOrgan === null) return;
    if (subjectsReady) linkSubject.current ??= subjectId;
    const pick =
      onHra && linkLoad.kind === "ready"
        ? organPick(linkOrgan, linkLoad.parts, linkLoad.groups)
        : null;
    const step = linkStep({
      settled: linkSettled,
      organAtlas,
      loaded: pick !== null,
      targetDepth,
      ctShown: ctOn,
      taken: linkGone || (subjectsReady && linkSubject.current !== subjectId),
    });
    if (step === "wait") return;
    if (step === "atlas") {
      // The link's choice, not the person's.
      anatomyDispatch({ type: "atlas", atlasId: apartAtlas, chosen: false });
      return;
    }
    setLinkOrgan(null);
    if (step === "open" && pick) onPick({ ...pick, ctMissing: linkForCt.current });
  }, [
    linkOrgan,
    subjectsReady,
    subjectId,
    onHra,
    linkLoad,
    linkSettled,
    organAtlas,
    apartAtlas,
    targetDepth,
    ctOn,
    linkGone,
    onPick,
    anatomyDispatch,
  ]);
  const ctAvailable = ctReferenceAvailable({
    demo: isDemo,
    sex: bodySex,
    installed: anatomy.ctReference,
  });
  const ctShown = ctAvailable && ctOn;
  useEffect(() => {
    if (linkCt === null) return;
    const step = ctLinkStep({
      // Followed from the open view, that one goes first, and its heart with it.
      settled: linkSettled && ctHeart === null,
      installed: anatomy.ctReference,
      female: bodySex === "female",
      opened: linkCt.opened,
      shown: ctShown,
      loaded: ctHeart !== null,
      failed: ctFailed,
      taken: linkGone || targetDepth > 0 || (subjectsReady && !isDemo),
    });
    if (step === "wait") return;
    if (step === "female") {
      // For this visit, as a pick in the list would be.
      setDemoSexPick({ personRef: biomarkers.personRef, sex: "female" });
      return;
    }
    if (step === "open") {
      setCtFailed(false);
      setCtOn(true);
      setLinkCt({ organ: linkCt.organ, opened: true });
      return;
    }
    setLinkCt(null);
    if (step === "focus" && ctHeart) onHeartFocus(new Box3().setFromObject(ctHeart));
    if (step === "atlas") {
      linkForCt.current = true;
      anatomyDispatch({ type: "depth", depth: focusDepth(linkCt.organ) });
      setLinkOrgan(linkCt.organ);
    }
  }, [
    linkCt,
    linkSettled,
    anatomy.ctReference,
    bodySex,
    ctShown,
    ctHeart,
    ctFailed,
    linkGone,
    targetDepth,
    subjectsReady,
    isDemo,
    biomarkers.personRef,
    onHeartFocus,
    anatomyDispatch,
  ]);
  if (!subjectsReady) return <BodyTwinLoading />;

  const demoBody = DEMO_BODIES[demoBodyIdFor(demoSex)];
  // The rigged bake replaces the static body when installed; until the status
  // answers there is no URL, so the demo body is never loaded twice.
  const demoRigged = anatomy.rigged?.[demoBody.id] === true;
  const demoUrl =
    anatomy.rigged === null && preview === undefined
      ? null
      : demoRigged
        ? riggedBodyApiUrl(demoBody.id)
        : demoBodyApiUrl(demoBody.id);
  // "Fit atlas to body": the atlas refitted to this rigged demo body in
  // Blender, where it is made here; the body then stands unposed.
  const fittedContext = {
    bodyId: isDemo ? demoBody.id : null,
    rigged: demoRigged,
    atlasId: anatomy.state.atlasId,
    installed: anatomy.fitted,
  };
  const fittedOn = fittedShown(anatomy.state.fitAtlas, fittedContext);
  // A female body on HRA female gets the s0859 ribcage where its build is here.
  const skeletonUrl = skeletonUrlFor({
    atlasId: anatomy.state.atlasId,
    sex: bodySex,
    fittedBody: isDemo && fittedOn ? demoBody.id : null,
    installed: anatomy.skeletons,
    source: anatomy.ctReference,
  });
  // The female demo body on HRA female: BodyParts3D's vessels, head to feet.
  const fullBodyVessels = fullBodyVesselsOn({
    demo: isDemo,
    sex: bodySex,
    atlasId: anatomy.state.atlasId,
    fitted: fittedOn,
    installed: anatomy.state.installed,
  });
  const apartControl: ApartControl = {
    available: apartOffered,
    missing: apartMissing,
    store: takeApart,
    female: anatomy.state.atlasId === "hra-f",
    reducedMotion,
  };
  const ctControl = {
    available: ctAvailable,
    on: ctShown,
    onChange: (on: boolean) => {
      if (on !== ctOn) setHeartFocus(null);
      if (on) setCtFailed(false);
      // Back from the CT reference the body is whole, so its parts can be picked at once.
      if (ctShown && !on) takeApart.set({ t: 0 });
      setCtOn(on);
    },
    onHeart: ctHeart ? () => onHeartFocus(new Box3().setFromObject(ctHeart)) : null,
    failed: ctFailed,
  };
  // Full screen shows the 3D body alone, and so does a chat card (no onSlices there).
  const openSlices =
    onSlices && !environment.active
      ? () => {
          // The CT reference is not one of this switch's views, so it closes first.
          ctControl.onChange(false);
          onSlices(bodyOrgan);
        }
      : undefined;
  const particleControl: GlucoseControlModel = {
    density: particleDensity,
    status: particleStatus,
    unavailable: glucoseUnavailable(
      anatomy.state.atlasId,
      fittedOn,
      motion.clip !== null,
      fullBodyVessels,
    ),
    onDensity: setParticleDensity,
    onRetry: () => setParticleRetry((value) => value + 1),
  };

  // One card for a picked part: inline in the panel's Parts tab, in the environment in
  // the bottom stack. It describes one view, so entering or leaving closes it.
  const organsOn = organsViewOn(anatomy.state.targetDepth, ctShown);
  const atlasOn = atlasShown(anatomy.state, ctShown);
  const partCard = picked ? (
    <PartCard
      picked={picked}
      linked={linked}
      organ={pickedOrgan}
      selectedId={biomarkers.selectedId}
      store={environment.active ? anchorStore : null}
      // In a chat card nothing keeps the picture in sight, so the card stays where it is.
      reveal={hero}
      organsOn={organsOn}
      pageHref={
        picked.target.kind === "part"
          ? pickedPartHref(picked.target.group, anatomy.state.atlasId)
          : null
      }
      onSelectRow={(id) => {
        biomarkers.onSelect(id);
        // The row and its notes are on the Biomarkers tab, so the panel shows it.
        if (!id) return;
        if (environment.active) environment.openPanel("details");
        onPanel({ type: "tab", tab: "biomarkers" });
        // One search serves every tab: what found the part would hide its biomarker.
        onPanel({ type: "query", query: "" });
        if (environment.active) return;
        // The pressed row goes with the Parts tab, so focus goes to the tab that opened.
        requestAnimationFrame(() =>
          panelAnchor?.nextElementSibling
            ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
            ?.focus({ preventScroll: true }),
        );
      }}
      onClose={closeCard}
    />
  ) : null;
  // The Parts tab lists the atlas's organs and systems to light, as View's Highlight menu
  // does. In Body and in the CT reference no organ shows, so there is no list.
  const { load: atlasLoad } = anatomy.state;
  const selectPart = (id: string | null) => {
    // Another part lights, so the picked one's card and its close-up go.
    setPicked(null);
    if (resetPickedHeart) resetView();
    const option = highlightOptions(atlasLoad.kind === "ready" ? atlasLoad : null).find(
      (item) => item.value === id,
    );
    const highlight = option?.highlight ?? null;
    anatomyDispatch({ type: "highlight", highlight });
    // The chat hears of a part chosen here as it does of one tapped on the body.
    onPickPart?.(
      highlight === null
        ? null
        : highlight.kind === "system"
          ? { group: null, system: highlight.ids[0] ?? null }
          : { group: highlight.ids[0] ?? null, system: null },
    );
  };

  // The wrapper places the pick's dot over the canvas; in the environment it
  // has no box, so the view stays a cell of the environment's grid. The tree
  // is the same either way, so the canvas never remounts.
  const viewport = (body: BodyModel) => {
    const currentLoad = body.url === modelLoad?.url ? modelLoad.status : null;
    // The scan's markers, measurement lines and landmark names belong to the
    // whole scan: hidden while it is apart, back at 0 with the same tick boxes.
    const landmarks = landmarkView({
      kind: body.kind,
      apart: apartShown,
      landmarksOn: showLandmarks,
      shown: { markers: shownMarkers, measures: shownMeasures },
      all: geometry,
      chosen: highlightId,
    });
    // In the CT reference view the body is not drawn: the cover follows the CT's load.
    const ready = ctShown
      ? ctScene !== null
      : currentLoad === "ready" && scanScene !== null;
    const failed = ctShown ? ctFailed : currentLoad === "error";
    const shared = hero && !environment.active;
    const stage = (
      <div
        className={
          environment.active ? "contents" : shared ? "relative h-full" : "relative"
        }
      >
        <div
          className={
            environment.active
              ? "twin-environment-view relative overflow-hidden"
              : // The same height as the side panel (`--twin-view-height` in globals.css).
                `wearables-hero relative overflow-hidden rounded-xl ${shared ? "h-full" : "twin-viewport-size"}`
          }
          // The 3D view takes focus (a click, or Tab); focused or hovered, the
          // keys walk (walk-controls.tsx). Inline, focus is also what lets the
          // wheel zoom (wheel-zoom.ts).
          ref={setView}
          // Taken apart, the stage turns to the body stage's dark (globals.css), so pale bones read in light too.
          data-apart={(apartOn && !ctShown && !environment.active) || undefined}
          tabIndex={ready && !glLost ? 0 : undefined}
          role={ready && !glLost ? "application" : "group"}
          aria-label={VIEW_LABEL}
          aria-busy={!ready && !failed && !glLost}
          {...{ [WALK_SURFACE_ATTR]: "" }}
        >
          {body.url !== null && (
            <div
              className={
                ready && !glLost ? "absolute inset-0" : "invisible absolute inset-0"
              }
            >
              <Canvas
                key={canvasKey}
                camera={camera}
                frameloop="demand"
                dpr={[1, 1.5]}
                gl={{
                  antialias: true,
                  alpha: true,
                  powerPreference: "low-power",
                  toneMapping: ACESFilmicToneMapping,
                  toneMappingExposure: 1.1,
                }}
              >
                <ContextLossWatcher onLost={onGlLost} onFresh={onGlFresh} />
                <ScanEnvironment intensity={light.environment} />
                {/* Z-up scene: the sky is +Z, the key is front-top (the body faces -Y), the rim behind.
            The environment changes only colours and intensities, never the light count. */}
                <hemisphereLight
                  position={[0, 0, 1]}
                  color={HEMISPHERE_SKY}
                  groundColor={HEMISPHERE_GROUND}
                  intensity={light.hemisphere}
                />
                <directionalLight
                  position={[0, -2.4, 3.2]}
                  intensity={light.key}
                  color={light.keyColor}
                />
                <directionalLight position={[0, 2.5, 1.5]} intensity={light.rim} />
                {ctShown ? (
                  <CtReferenceScene
                    url={ctReferenceUrl(skeletonVersion())}
                    camera={camera}
                    dark={look ? look.world.dark : dark}
                    resetKey={resetKey}
                    autoRotate={autoRotate && !background}
                    reducedMotion={reducedMotion}
                    onUserRotate={onUserRotate}
                    onControls={onControls}
                    onScene={setCtScene}
                    onHeart={setCtHeart}
                    onReady={onCtReady}
                    onError={onCtError}
                  />
                ) : (
                  <>
                    <BodyScan
                      url={body.url}
                      kind={body.kind}
                      onError={onModelError}
                      onReady={onModelReady}
                      dark={look ? look.world.dark : dark}
                      camera={camera}
                      showLandmarks={landmarks.on}
                      resetKey={resetKey}
                      autoRotate={autoRotate && !background}
                      cameraPaused={background}
                      onUserRotate={onUserRotate}
                      markers={landmarks.on ? landmarks.markers : NO_MARKERS}
                      measures={landmarks.on ? landmarks.measures : NO_MEASURES}
                      highlightId={highlightId ?? panel.hoverId}
                      onHover={onHover}
                      onLabels={setLabelScreen}
                      onScene={setScanScene}
                      onControls={onControls}
                      world={look?.world ?? null}
                      walk={environment.active}
                      getControls={getControls}
                    />
                    <BodyMotion
                      binding={motion.binding}
                      clip={motion.clip}
                      tempo={motion.tempo}
                      video={motion.video}
                      rates={motion.rates}
                      stance={
                        body.kind === "demo"
                          ? demoStanceFor(demoBody.id, anatomy.state.atlasId, fittedOn)
                          : null
                      }
                    />
                  </>
                )}
                <HeartFocus
                  request={background ? null : heartFocus}
                  getControls={getControls}
                  reducedMotion={reducedMotion}
                />
                <ProjectAnchor point={picked?.point ?? null} store={anchorStore} />
                {ctShown ? null : (
                  <AnatomyLayers
                    scanRoot={scanScene}
                    statureM={body.kind === "scan" ? snapshotStature(properties) : null}
                    atlasId={anatomy.state.atlasId}
                    fittedBody={body.kind === "demo" && fittedOn ? demoBody.id : null}
                    skeletonUrl={skeletonUrl}
                    standaloneVessels={fullBodyVessels}
                    peripheralNerves
                    requested={anatomy.state.requested}
                    retry={anatomy.state.retry}
                    // The atlas cannot follow the bones, so it sweeps away while the body moves.
                    targetDepth={motion.clip ? 0 : anatomy.state.targetDepth}
                    layers={anatomy.state.layers}
                    hiddenSystems={anatomy.state.hiddenSystems}
                    hiddenGroups={anatomy.state.hiddenGroups}
                    highlight={anatomy.state.highlight}
                    highlightFromPick={pickLit}
                    reducedMotion={reducedMotion}
                    moving={motion.clip !== null}
                    // Body ↔ Organs and a change of body are Twin Recap's sweep (#985), not a fade.
                    sweep
                    // The live effects run along the organs in place, so they wait while the body is apart.
                    visualization={
                      apartOn
                        ? null
                        : liveMode === "glucose"
                          ? {
                              kind: "glucose",
                              model: {
                                density: particleDensity,
                                retry: particleRetry,
                                status: particleStatus,
                                onStatus: setParticleStatus,
                              },
                            }
                          : liveMode === "hr" || playing
                            ? {
                                kind: "hr",
                                model: {
                                  enabled: liveOn,
                                  vitals: liveVitals,
                                  heartBpm: animationHeart.bpm,
                                  chambers,
                                  onStatus: setLiveStatus,
                                },
                              }
                            : null
                    }
                    onLoad={anatomy.onLoad}
                    onSweepShows={anatomy.onSweepShows}
                    // While apart the pieces name themselves under the pointer.
                    onPick={apartOn ? undefined : onPick}
                    onHeartFocus={apartOn ? undefined : onHeartFocus}
                    takeApart={apartAvailable ? takeApart : null}
                    takeApartSurface={body.kind === "scan" ? "scan" : "demo"}
                  />
                )}
              </Canvas>
            </div>
          )}
          {glLost ? (
            <div
              role="alert"
              className="bg-card/90 absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm"
            >
              <p>{BODY_VIEW_LOST}</p>
              <Button
                onClick={() => {
                  setGlLost(false);
                  setModelLoad(null);
                  setCanvasKey((value) => value + 1);
                }}
              >
                {BODY_VIEW_RELOAD}
              </Button>
            </div>
          ) : !ready ? (
            <div
              role={failed ? "alert" : "status"}
              className="bg-muted text-muted-foreground absolute inset-0 grid place-items-center p-4 text-center text-sm"
            >
              {!failed
                ? BODY_MODEL_LOADING
                : ctShown
                  ? CT_REFERENCE_FAILED
                  : body.kind === "demo"
                    ? DEMO_LOAD_ERROR
                    : SCAN_LOAD_ERROR}
            </div>
          ) : null}
          {ready && wheelHint ? (
            <p role="status" className="twin-wheel-hint">
              {WHEEL_ZOOM_HINT}
            </p>
          ) : null}
          {ready && landmarks.on
            ? labelScreen.map((row) => (
                <div
                  key={row.id}
                  className="bg-popover text-popover-foreground border-border text-caption pointer-events-none absolute z-10 rounded border px-1.5 py-0.5"
                  style={{
                    left: row.x,
                    top: row.y,
                    transform: "translate(-50%, -120%)",
                  }}
                >
                  {row.text}
                </div>
              ))
            : null}
        </div>
        {picked?.point && !environment.active && !apartOn ? (
          <PickDot store={anchorStore} />
        ) : null}
        {environment.active ? null : (
          <button
            ref={viewButtonRef}
            type="button"
            className="twin-view-button"
            aria-expanded={viewOpen}
            aria-controls={viewOpen ? viewFaceId : undefined}
            onClick={() => (viewOpen ? closeView() : setViewOpen(true))}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            {VIEW_BUTTON}
          </button>
        )}
        {apartOn && !environment.active ? (
          <TakeApartLayerNames store={takeApart} />
        ) : null}
      </div>
    );
    return shared ? (
      <TwinHeroViewport
        readCamera={() => {
          const controls = controlsRef.current;
          if (!ready || !scanScene || !controls || glLost) return null;
          const stature = body.kind === "scan" ? snapshotStature(properties) : null;
          return captureScanCamera(
            readScanFrame(scanScene, stature),
            camera,
            controls.target,
          );
        }}
      >
        {stage}
      </TwinHeroViewport>
    ) : (
      stage
    );
  };

  // Inline on lg: the toolbar across the top, the canvas on the left with the
  // live lines under it, and the side panel beside the canvas with its height
  // (`.twin-side-panel`); below lg they stack in that order. In the environment
  // the same elements cover the window: the canvas fills it and the toolbar
  // floats over it, as do the Anatomy and Details panels of the rail. The
  // canvas and the toolbar only change class on enter or exit, so they never
  // remount; the rail is rebuilt, and the panel's search and tab live in
  // `panel` here, so they survive it, as they do the move between the side
  // panel and standing alone below.
  const inEnvironment = environment.active;
  // The atlas's credit and licences, in the Source fold.
  const atlasCredit = (
    <AtlasCredit
      atlasId={anatomy.state.atlasId}
      fittedShown={fittedOn}
      skeletonShown={skeletonUrl !== null}
      ctShown={ctShown}
      vesselsShown={fullBodyVessels}
      load={anatomy.state.load}
    />
  );
  // The demo body's own credit and licences (ANNY).
  const annyLine = (
    <p className="text-muted-foreground text-caption mt-3 leading-relaxed">
      {demoRigged ? RIGGED_ATTRIBUTION : demoBody.attribution}{" "}
      <a
        href={ANNY_CODE_LICENCE_URL}
        target="_blank"
        rel="noreferrer"
        className="underline"
      >
        Apache-2.0
      </a>{" "}
      ·{" "}
      <a
        href={ANNY_SHAPE_LICENCE_URL}
        target="_blank"
        rel="noreferrer"
        className="underline"
      >
        CC0 1.0
      </a>{" "}
      ·{" "}
      <a href={ANNY_PAPER_URL} target="_blank" rel="noreferrer" className="underline">
        arXiv:2511.03589
      </a>
    </p>
  );
  // Where the data and the bodies come from, with the licences, in one fold, closed at
  // first. At the foot of the panel, or in a chat card in the picture's column; outside the
  // chat it stays as the person leaves it.
  // A scan focused on skin loads no atlas and has no credit of its own.
  const [sourceOpen, toggleSource] = sourcePanel;
  const sourceFold =
    sources || isDemo || atlasOn || ctShown ? (
      <CollapsiblePanel
        label={SOURCE_FOLD}
        open={inChat ? chatFold.source : sourceOpen}
        onToggle={
          inChat
            ? () => setChatFold((fold) => ({ ...fold, source: !fold.source }))
            : toggleSource
        }
        className="twin-chat-fold"
      >
        {/* Taken apart: the pieces' credits first, then the page's. */}
        <TakeApartCredits store={takeApart} female={apartControl.female} />
        {sources}
        {/* The CT reference stands in for the atlas and the demo body: its credit alone. */}
        {atlasOn || ctShown ? atlasCredit : null}
        {isDemo && !ctShown ? annyLine : null}
      </CollapsiblePanel>
    ) : null;
  // The anchor is there exactly while the viewer stands in the page, so Source has one place.
  const sourceInViewer = hero && panelAnchor !== null;
  const viewer = (
    body: BodyModel,
    rail: Readonly<{
      anatomy: (part: AnatomyPart) => ReactNode;
      panel: BodyPanelProps;
    }>,
  ) => {
    // The handlers that read refs go in as JSX props below (the React compiler allows only that).
    const toolbar: ViewFaceToolbar = {
      autoRotate,
      onToggleRotate: () => {
        setHeartFocus(null);
        const next = !wantRotate;
        setWantRotate(next);
        setAutoRotate(next);
      },
      landmarks:
        body.kind === "scan"
          ? {
              shown: showLandmarks,
              onToggle: () =>
                setLandmarksChoice({ scan: scanKey, value: !showLandmarks }),
            }
          : undefined,
      motion: motion.control,
      environment: { active: inEnvironment, onToggle: environment.toggle },
      liveVitals: {
        mode: liveMode,
        onSelect: selectLiveMode,
        hrUnavailable: reducedMotion ? "HR animation is off with reduced motion." : null,
        heartRate: {
          bpm: animationHeart.bpm,
          overridden: currentOverride !== null,
          nightPlayback: playing,
          onChange: (bpm) =>
            setHeartOverride({
              subjectId,
              personRef: isDemo ? biomarkers.personRef : null,
              bpm,
            }),
          onReset: () => setHeartOverride(null),
        },
        glucose: particleControl,
      },
      heartChambers: chambersAvailable
        ? { on: chambersWanted, onToggle: toggleChambers }
        : undefined,
    };
    const viewFace = (
      <ViewFace
        id={viewFaceId}
        placement={placement}
        onClose={closeView}
        toolbar={toolbar}
        onReset={resetView}
        onZoom={zoom}
        onLiveInteract={onUserRotate}
        anatomy={rail.anatomy("view")}
        overlays={
          body.kind === "scan" && showLandmarks ? (
            <ScanOverlayChoices
              overlays={overlays}
              onChange={(key) =>
                setOverlays((current) => ({ ...current, [key]: !current[key] }))
              }
            />
          ) : undefined
        }
        sections={viewSections}
        onToggleSection={toggleViewSection}
      />
    );
    // The panel's own top while View is open: Body | Organs, the slider and the notices.
    const viewLayer = (
      <div className="twin-view-layer">
        <div ref={measurePanelTop} className="twin-panel-top">
          {rail.anatomy("top")}
        </div>
        <div className="[&:not(:has(p))]:-mt-3">{rail.anatomy("notes")}</div>
        <hr />
        {viewFace}
        {/* The panel's own Source is hidden meanwhile; the credits stay one click away. */}
        {hero ? sourceFold : null}
      </div>
    );
    return (
      <div
        ref={environment.setContainer}
        // Takes focus on a canvas drag, so focus never falls back to the page behind.
        tabIndex={inEnvironment ? -1 : undefined}
        role={inEnvironment ? "dialog" : undefined}
        aria-modal={inEnvironment ? true : undefined}
        aria-label={inEnvironment ? ENVIRONMENT_LABEL : undefined}
        className={
          inEnvironment
            ? "twin-environment"
            : hero
              ? // A column, not a grid: a grid row would keep the pinned group in its place.
                "mt-4 flex min-w-0 flex-col gap-3"
              : "twin-view-grid"
        }
      >
        <div
          className={
            inEnvironment ? "twin-environment-bar" : hero ? undefined : "lg:col-span-2"
          }
        >
          {inEnvironment ? (
            <CollapsiblePanel
              label={TOOLBAR_PANEL}
              open={toolbarOpen}
              onToggle={toggleToolbar}
              className="twin-toolbar"
            >
              <ViewToolbar
                {...toolbar}
                onReset={resetView}
                onZoom={zoom}
                onLiveInteract={onUserRotate}
                environmentRef={environment.buttonRef}
              />
            </CollapsiblePanel>
          ) : null}
          {inEnvironment ? (
            <EnvironmentPanel
              label={PANEL_TEXT.scene}
              floating
              open={environment.state.open.scene}
              onToggle={() => environment.togglePanel("scene")}
            >
              <EnvironmentBar
                shown={environment.state.open.scene}
                preset={preset}
                followTime={followTime}
                onPreset={(next) =>
                  environment.dispatch({ type: "preset", preset: next })
                }
                onFollowTime={() => environment.dispatch({ type: "followTime" })}
              />
            </EnvironmentPanel>
          ) : null}
        </div>
        {viewport(body)}
        {/* Inline, the panel follows the view in the source, so below lg its
          Body and Organs toggle sits right under the body rather than after
          the cards; from lg the grid puts it beside the view (globals.css). */}
        {inEnvironment ? null : (
          <>
            <span ref={setPanelAnchor} hidden />
            <TwinSidePanel
              anatomy={rail.anatomy("top")}
              notes={rail.anatomy("notes")}
              panel={{
                ...rail.panel,
                parts: {
                  card: partCard,
                  // Taken apart, the atlas that lights is not drawn, so there is no list.
                  rows: organsOn && !apartOn ? partRows(atlasLoad) : [],
                  systemsOnly: hasSystemsOnly(atlasLoad),
                  note: organsOn && !apartOn ? partsNote(anatomy.state) : null,
                  prompt: partsPrompt({ ct: ctShown, apart: apartOn }),
                  selectedId: highlightValue(anatomy.state.highlight),
                },
              }}
              onPart={selectPart}
              inControls={hero}
              view={placement === "over" ? viewLayer : undefined}
            />
            {turnedPanel ? createPortal(viewLayer, turnedPanel) : null}
            {/* In the top of the page, not inside the panel's scroll box or under the pinned picture. */}
            {placement === "sheet" && typeof document !== "undefined"
              ? createPortal(
                  <BottomSheet
                    open
                    onClose={closeView}
                    label={VIEW_TITLE}
                    closeLabel={VIEW_CLOSE}
                    title={VIEW_TITLE}
                    modal={false}
                  >
                    {viewFace}
                  </BottomSheet>,
                  document.body,
                )
              : null}
          </>
        )}
        {inEnvironment ? null : (
          <>
            {belowStage ? (
              <div className={hero ? undefined : "lg:col-span-2"}>
                {belowStage(measured)}
              </div>
            ) : null}
          </>
        )}
        {/* Beside the 3D view, not in its role="application", so both read as text.
            Below 640 px in the environment they stack at the bottom (globals.css);
            inline they sit under the canvas, in its column. */}
        <div
          className={
            inEnvironment
              ? "twin-bottom-stack"
              : hero
                ? undefined
                : "twin-under-stage lg:col-start-1"
          }
        >
          <LiveLines
            status={liveOn ? liveStatus : IDLE_STATUS}
            vitals={liveVitals}
            animationHeart={animationHeart}
            timing={heartRhythm.timing}
            scheme={scheme}
            context={{
              on: liveOn,
              inEnvironment: environment.active && liveMode !== "glucose",
              reducedMotion,
            }}
            extra={motionLines(motion.control, anatomy.state.targetDepth > 0)}
          />
          {environment.active || !motion.control ? null : (
            <DayMotionBar
              state={{
                ...dayMotion,
                onFollow: (next) => {
                  motion.clearManual();
                  dayMotion.onFollow(next);
                },
              }}
              unavailable={motion.control.unavailable}
            />
          )}
          {environment.active ? null : nightSynthetic ? (
            <NightPlayback
              state={{
                ...night,
                onOpen: (open) => {
                  night.onOpen(open);
                  if (open) setInlineLiveMode("hr");
                },
              }}
              reducedMotion={reducedMotion}
            />
          ) : (
            <p className="text-muted-foreground mt-2 text-xs">{NIGHT_NEEDS_READINGS}</p>
          )}
          {environment.active || biomarkerSubject !== "demo" ? null : inChat ? (
            <CollapsiblePanel
              label={MY_DAY_TITLE}
              open={chatFold.day}
              onToggle={() => setChatFold((fold) => ({ ...fold, day: !fold.day }))}
              className="twin-chat-fold"
            >
              <MyDayPanel
                state={myDay}
                noPerson={biomarkers.status === "ok" && biomarkers.people.length === 0}
                titled={false}
              />
            </CollapsiblePanel>
          ) : (
            <MyDayPanel
              state={myDay}
              noPerson={biomarkers.status === "ok" && biomarkers.people.length === 0}
            />
          )}
          {/* In a chat card the fold is in the picture's column, like the folds above. */}
          {inChat && !environment.active ? sourceFold : null}
          {environment.active ? partCard : null}
        </div>
        {/* In this column with the pinned group, so the group stays over an open Source too. */}
        {sourceInViewer ? <div className="-mt-3">{sourceFold}</div> : null}
        {inEnvironment ? (
          <div className="twin-environment-rail">
            {/* The panels open by screen size on entry (environment-state.ts). */}
            {(["anatomy", "details"] as const).map((panel) => (
              <EnvironmentPanel
                key={panel}
                label={PANEL_TEXT[panel]}
                floating
                open={environment.state.open[panel]}
                onToggle={() => environment.togglePanel(panel)}
              >
                {panel === "anatomy" ? (
                  rail.anatomy("all")
                ) : (
                  <BodyPanel {...rail.panel} />
                )}
              </EnvironmentPanel>
            ))}
          </div>
        ) : null}
        {inEnvironment ? <ResearchLine /> : null}
      </div>
    );
  };

  return (
    // The pickers sit side by side only where their column has room: in the
    // slim panel beside a widened stage they stack, so no label is cut short.
    <div className="@container/pickers">
      <div className="mt-3 grid gap-3 @md/pickers:grid-cols-2">
        <Field
          as="select"
          label="Subject"
          value={subjectId}
          onChange={(event) => {
            setSubjectId(event.target.value);
            setScanLists(null);
            setAutoSyncing(0);
            setAutoSyncStopped(null);
            setViatarId("");
            onSubjectChange?.(event.target.value);
          }}
        >
          {subjectOptions(subjects).map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </Field>
        {isDemo ? (
          <Field
            as="select"
            label={DEMO_BODY_PICKER}
            value={demoSex}
            onChange={(event) => {
              const next = DEMO_SEXES.find((sex) => sex === event.target.value);
              if (next) setDemoSexPick({ personRef: biomarkers.personRef, sex: next });
            }}
          >
            {DEMO_SEXES.map((sex) => (
              <option key={sex} value={sex}>
                {DEMO_SEX_LABEL[sex]}
              </option>
            ))}
          </Field>
        ) : (
          <Field
            as="select"
            ref={scanPicker}
            label="Scan"
            value={shownViatarId}
            onChange={(event) => setViatarId(event.target.value)}
          >
            {listedScans.length === 0 ? (
              <option value="">
                {loadingScanLists
                  ? SCAN_LIST_LOADING
                  : currentLists?.error
                    ? SCAN_LIST_ERROR
                    : "No scans"}
              </option>
            ) : null}
            {listedScans.map((row) => (
              <option key={row.viatarId} value={String(row.viatarId)}>
                {scanLabel(row, pinnedViatarId)}
              </option>
            ))}
          </Field>
        )}
      </div>
      {subjectsFailed ? (
        <p role="status" className="text-muted-foreground mt-2 text-xs">
          {PEOPLE_FAILED}{" "}
          <button
            type="button"
            className="underline"
            disabled={subjectsRetrying}
            onClick={() => {
              setSubjectsRetrying(true);
              setSubjectsAttempt((attempt) => attempt + 1);
            }}
          >
            {subjectsRetrying ? PEOPLE_LOADING : PEOPLE_TRY_AGAIN}
          </button>
        </p>
      ) : null}
      {isDemo ? (
        <>
          {/* The CT reference is a real person's scan, and its own note says so. */}
          {ctShown ? null : (
            <p className="text-muted-foreground mt-2 text-xs">{DEMO_BODY_NOTE}</p>
          )}
          {showWebgl ? (
            viewer(
              { kind: "demo", url: demoUrl },
              {
                anatomy: (part: AnatomyPart) => (
                  <AnatomyControls
                    part={part}
                    bare={part !== "all"}
                    compact={!environment.active}
                    twoStop
                    state={anatomy.state}
                    installed={anatomy.installed}
                    dispatch={anatomy.dispatch}
                    onInteract={onUserRotate}
                    envelope="demo"
                    // BodyMotion poses a body to its stance once it has a rig binding.
                    posed={motion.binding !== null}
                    fitted={{
                      available: fittedAvailable(fittedContext),
                      shown: fittedOn,
                    }}
                    skeletonShown={skeletonUrl !== null}
                    ct={ctControl}
                    bodyCredit={annyLine}
                    vesselsShown={fullBodyVessels}
                    apart={apartControl}
                    onSlices={openSlices}
                  />
                ),
                panel: {
                  properties: [],
                  markers: NO_MARKERS,
                  measures: NO_MEASURES,
                  selectedId: null,
                  biomarkers,
                  tabs: DEMO_PANEL_TABS,
                  panel,
                  onPanel,
                },
              },
            )
          ) : (
            <p className="text-muted-foreground mt-3 text-sm">{DEMO_NEEDS_WEBGL}</p>
          )}
        </>
      ) : (
        <>
          <p className="text-muted-foreground mt-2 text-xs">Label is {LABEL_HINT}.</p>
          {preview === undefined && selectedSubject && !selectedSubject.isSelf ? (
            <SubjectWhoopRow
              key={selectedSubject.id}
              subjectId={selectedSubject.id}
              label={selectedSubject.label}
              onChanged={() => setVitalsRefresh((n) => n + 1)}
            />
          ) : null}
          {scannerActions || defaultActions || deleteAction ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {scannerActions ? (
                <Button
                  disabled={autoSyncing > 0 || syncing || deletingScan}
                  onClick={syncNow}
                >
                  {syncLabel}
                </Button>
              ) : null}
              {defaultActions ? (
                <Button
                  disabled={savingDefault}
                  onClick={() => saveDefault(isPinned ? null : selectedViatar)}
                >
                  {isPinned ? SCAN_CLEAR_DEFAULT : SCAN_SET_DEFAULT}
                </Button>
              ) : null}
              {deleteAction ? (
                <ScanDeleteButton
                  key={scanKey}
                  subjectId={subjectId}
                  viatarId={selectedViatar}
                  fromScanner={subjectKind === "scanner"}
                  disabled={syncing || autoSyncing > 0 || deletingScan}
                  onBusy={setDeletingScan}
                  onDone={(outcome) => onScanDeleted(subjectId, selectedViatar, outcome)}
                />
              ) : null}
            </div>
          ) : null}
          {scanDeleted?.subjectId === subjectId ? (
            <p
              role={scanDeleted.outcome.gone ? "status" : "alert"}
              className="text-muted-foreground mt-2 text-xs"
            >
              {scanDeleted.outcome.text}
            </p>
          ) : null}
          {preview === undefined && subjectId.length > 0 && !isDemo ? (
            <BodyLoopExportImport
              subjectId={subjectId}
              disabled={deletingScan}
              onImported={() => void reloadScanLists(subjectId)}
            />
          ) : null}
          {shownSyncFailure ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <p className="text-muted-foreground">
                {scanSyncFailedText(shownSyncFailure)}
              </p>
              {syncRetryHelps(shownSyncFailure) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={syncing || autoSyncing > 0 || deletingScan}
                  onClick={syncNow}
                >
                  {SCAN_SYNC_RETRY}
                </Button>
              ) : null}
            </div>
          ) : null}
          {shownSyncModel && modelSkipped(shownSyncModel) ? (
            <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <p className="text-muted-foreground">
                {scanModelSkippedText(shownSyncModel, MAX_GLB_MB)}
              </p>
              {modelRetryHelps(shownSyncModel) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={syncing || autoSyncing > 0 || deletingScan}
                  onClick={syncNow}
                >
                  {SCAN_SYNC_RETRY}
                </Button>
              ) : null}
            </div>
          ) : null}
          {defaultError ? (
            <p className="text-muted-foreground mt-2 text-xs">{SCAN_DEFAULT_FAILED}</p>
          ) : null}
          {autoSyncing > 0 ? (
            <p role="status" className="text-muted-foreground mt-2 text-xs">
              {scanAutoSyncing(autoSyncing)}
            </p>
          ) : autoSyncStopped ? (
            <p role="status" className="text-muted-foreground mt-2 text-xs">
              {autoSyncStoppedByScanner(autoSyncStopped)
                ? SCAN_AUTO_SYNC_STOPPED
                : scanAutoSyncFailedText(autoSyncStopped)}
            </p>
          ) : null}
          {currentLists?.error || (currentLists?.locked && listedScans.length === 0) ? (
            <p role="alert" className="text-muted-foreground mt-3 text-sm">
              {currentLists.error ? SCAN_LIST_ERROR : BODYLOOP_LOCKED}
            </p>
          ) : null}
          {waitingForScan ? (
            showWebgl ? (
              <BodyViewportLoading
                label={loadingScanLists ? SCAN_LIST_LOADING : BODY_MODEL_LOADING}
              />
            ) : null
          ) : listedScans.length === 0 ? (
            !currentLists?.error &&
            !currentLists?.locked && (
              <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                {BODYLOOP_NO_SCANS}
              </p>
            )
          ) : (
            <>
              {scanMeta ? (
                <p className="text-muted-foreground mt-3 text-xs">{scanMeta}</p>
              ) : null}
              {snapshot && !readyMesh ? (
                <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                  {BODYLOOP_NO_MESH}
                </p>
              ) : null}
              {(readyMesh && snapshot) ||
              geometry.markers.length + geometry.measures.length > 0 ? (
                <>
                  {/* With a 3D view the tick boxes sit in View › Anatomy while Landmarks is on;
                      without one there is no View, so they stand here in their fold. */}
                  {!(showWebgl && readyMesh && snapshot) ? (
                    <ScanOverlayBox
                      open={overlaysOpen}
                      onToggle={toggleOverlays}
                      overlays={overlays}
                      onChange={(key) =>
                        setOverlays((current) => ({ ...current, [key]: !current[key] }))
                      }
                    />
                  ) : null}
                  {showWebgl && readyMesh && snapshot ? (
                    <>
                      {viewer(
                        { kind: "scan", url: `/api/vitronic/avatar/${snapshot.id}` },
                        {
                          anatomy: (part: AnatomyPart) => (
                            <AnatomyControls
                              part={part}
                              bare={part !== "all"}
                              compact={!environment.active}
                              twoStop
                              state={anatomy.state}
                              installed={anatomy.installed}
                              dispatch={anatomy.dispatch}
                              onInteract={onUserRotate}
                              apart={apartControl}
                              onSlices={openSlices}
                            />
                          ),
                          panel: scanPanel,
                        },
                      )}
                    </>
                  ) : readyMesh ? (
                    <p className="text-muted-foreground mt-3 text-sm">
                      {SCAN_NEEDS_WEBGL}
                    </p>
                  ) : null}
                </>
              ) : null}
            </>
          )}
          {/* Without a mesh the panel stands here, under the selectors. Swapping to a
              scan with one moves it beside the view and remounts it; `panel` keeps
              its search and tab. */}
          {!waitingForScan && !panelInRail && hasPanelRows ? (
            <div className="mt-3">
              <BodyPanel {...scanPanel} />
            </div>
          ) : null}
        </>
      )}
      {inChat || sourceInViewer ? null : sourceFold}
    </div>
  );
};
