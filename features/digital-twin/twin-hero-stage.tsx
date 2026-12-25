"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { useReducedMotion } from "@/infrastructure/ui-kit/use-reduced-motion";

import {
  YourDayViewer,
  type ViewerEffects,
  type ViewerAvailability,
} from "./day/your-day-viewer";
import { TWIN_HERO_COPY, YOUR_DAY_COPY } from "./twin-page-copy";
import { type ScanCameraHandoff } from "./day/scan-camera-handoff";
import { type BodySex } from "./anatomy/atlas-sex";
import { loadCohortPeople } from "./biomarkers/cohort-client";
import { freshTwinBodySex, stageBodySex } from "./day/your-day-body-sex";
import { loadSubjects } from "./load-subjects";
import { useTwinPerson } from "./twin-person-selection";

type View = "twin" | "day";
type Layer = View | "day-loading";

const Stage = createContext<{
  scan: HTMLDivElement | null;
  panel: HTMLDivElement | null;
  replay: HTMLDivElement | null;
  /** Over the stage's foot: Your Day's organ-effects caption, beside the body it describes. */
  caption: HTMLDivElement | null;
  register: (layer: Layer) => () => void;
  dayEffects: (effects: ViewerEffects) => void;
  setScanCamera: (read: (() => ScanCameraHandoff | null) | null) => void;
  setBodySex: (sex: BodySex | null | undefined) => void;
  setDayBodySex: (sex: BodySex | null) => void;
  /** Your Twin is mounted and shares its body, so Your Day reads none itself. */
  twinMounted: boolean;
} | null>(null);

const EMPTY: ViewerEffects = {};
const SWEEP_ANIMATION = {
  in: "twin-hero-sweep-in",
  away: "twin-hero-sweep-away",
} as const;
const ORGAN_REVEAL_DELAY_MS = 120;

export function TwinHeroStage({
  view,
  enabled,
  children,
  panelHeader,
}: Readonly<{
  view: View;
  enabled: boolean;
  children: ReactNode;
  panelHeader?: ReactNode;
}>) {
  const root = useRef<HTMLDivElement>(null);
  const scanCamera = useRef<(() => ScanCameraHandoff | null) | null>(null);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({
    twin: false,
    day: false,
    "day-loading": false,
  });
  const [scan, setScan] = useState<HTMLDivElement | null>(null);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const [replay, setReplay] = useState<HTMLDivElement | null>(null);
  const [caption, setCaption] = useState<HTMLDivElement | null>(null);
  const [day, setDay] = useState<ViewerEffects | null>(null);
  const [handoff, setHandoff] = useState<ScanCameraHandoff | null>(null);
  // Your Twin's body sex: Your Day shows the same donor's organs (#1064).
  // Undefined while Your Twin is not mounted (Your Day opened directly); then
  // Your Day's own reading of the same body is used (#1069).
  const [twinBodySex, setBodySex] = useState<BodySex | null | undefined>(undefined);
  // Undefined until Your Day has read it; the atlas waits for one of the two.
  const [dayBodySex, setDayBodySex] = useState<BodySex | null | undefined>(undefined);
  // A Try again when the atlas failed: the viewer clears its failed atlases.
  const [atlasRetry, setAtlasRetry] = useState(0);
  const bodySex = stageBodySex(twinBodySex, dayBodySex);
  const twinMounted = twinBodySex !== undefined;
  const [atlasState, setAtlasState] = useState<{
    handoff: ScanCameraHandoff | null;
    status: ViewerAvailability;
  } | null>(null);
  const [replayUiReady, setReplayUiReady] = useState(false);
  const [organRevealReady, setOrganRevealReady] = useState(false);
  const reducedMotion = useReducedMotion();

  const [actions] = useState(() => ({
    register: (target: Layer) => {
      setLayers((current) => ({ ...current, [target]: true }));
      return () => {
        setLayers((current) => ({ ...current, [target]: false }));
      };
    },
    dayEffects: setDay,
    setScanCamera: (read: (() => ScanCameraHandoff | null) | null) => {
      scanCamera.current = read;
    },
    setBodySex,
    setDayBodySex,
    atlasAvailability: (status: ViewerAvailability, source: ScanCameraHandoff | null) => {
      setAtlasState({ handoff: source, status });
    },
  }));

  const dayLoading = view === "day" && layers["day-loading"];
  const dayReady = view === "day" && layers.day;
  // Keep the frame during loading, but do not show it for a gate or an error.
  const active = enabled && (view === "twin" || dayReady || dayLoading);
  const hasTwinFrame = layers.twin;
  const atlas = atlasState?.handoff === handoff ? atlasState.status : "loading";

  useLayoutEffect(() => {
    if (view === "day") setHandoff(scanCamera.current?.() ?? null);
  }, [view]);

  // Use inputs that don't depend on the current pane or replay contents.
  useLayoutEffect(() => {
    const host = root.current;
    const page = host?.closest<HTMLElement>(".shell-main");
    if (!host || !page) return;
    const header = host.previousElementSibling;
    const measure = () => {
      const top = page.getBoundingClientRect().top - page.scrollTop;
      host.style.setProperty("--twin-view-height", `${page.clientHeight}px`);
      host.style.setProperty(
        "--twin-stage-offset",
        `${Math.max(0, host.getBoundingClientRect().top - top)}px`,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (view !== "day") {
      setReplayUiReady(false);
      return;
    }
    const workspace = root.current;
    if (!hasTwinFrame || !dayReady || replayUiReady || !workspace) {
      return;
    }
    let cancelled = false;
    const waitForEntrance = () => {
      if (cancelled) return;
      // Only wait for the entrance, not chart updates, playback, or the atlas fade itself.
      const entrances = Array.from(workspace.querySelectorAll(".twin-workspace-content"))
        .flatMap((element) => element.getAnimations())
        .filter(
          (animation) =>
            animation instanceof CSSAnimation &&
            animation.animationName === "twin-workspace-content-in",
        );
      const pending = entrances.filter(
        ({ playState }) => playState !== "finished" && playState !== "idle",
      );
      if (pending.length === 0) setReplayUiReady(true);
      else
        void Promise.allSettled(pending.map(({ finished }) => finished)).then(
          waitForEntrance,
        );
    };
    waitForEntrance();
    return () => {
      cancelled = true;
    };
  }, [dayReady, hasTwinFrame, replayUiReady, view]);

  useLayoutEffect(() => {
    if (view === "twin") {
      setOrganRevealReady(false);
      return;
    }
    if (!dayReady || !replayUiReady || atlas !== "ready" || organRevealReady) return;
    if (reducedMotion) {
      setOrganRevealReady(true);
      return;
    }
    const timer = window.setTimeout(
      () => setOrganRevealReady(true),
      ORGAN_REVEAL_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [atlas, dayReady, organRevealReady, reducedMotion, replayUiReady, view]);

  const showAtlas =
    view === "day" &&
    active &&
    (!hasTwinFrame || (organRevealReady && atlas === "ready"));
  // The atlas sweeps in or away only as it comes to the front or leaves it
  // (globals.css), and the mark goes when the sweep ends: the grid above is
  // hidden for a moment while switching, and a still-marked sweep would replay.
  const [sweep, setSweep] = useState<"in" | "away" | null>(null);
  // The replay's organ focus, kept while the atlas sweeps away: without it the
  // organs turn opaque mid-sweep.
  const [leaving, setLeaving] = useState<ViewerEffects>(EMPTY);
  const wasShown = useRef(showAtlas);
  useLayoutEffect(() => {
    if (wasShown.current === showAtlas) return;
    wasShown.current = showAtlas;
    setSweep(reducedMotion ? null : showAtlas ? "in" : "away");
    // `day` is still this render's, from before Your Day let go of it. Only
    // the organ focus stays; the replay's particles and callbacks go with it.
    if (!showAtlas) setLeaving(day?.showVitals ? { showVitals: true } : EMPTY);
  }, [day, reducedMotion, showAtlas]);
  // Cancelled too: hidden mid-sweep, it must not replay when shown again. Only
  // the running sweep's own end counts, not one it interrupted.
  const atlasLayer = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const end = (event: Event) => {
      if (event.target !== node || !(event instanceof AnimationEvent)) return;
      setSweep((current) =>
        current !== null && event.animationName === SWEEP_ANIMATION[current]
          ? null
          : current,
      );
    };
    node.addEventListener("animationend", end);
    node.addEventListener("animationcancel", end);
    return () => {
      node.removeEventListener("animationend", end);
      node.removeEventListener("animationcancel", end);
    };
  }, []);
  // Stable across seeks: a 3D canvas below re-renders whenever a context above it changes.
  const stage = useMemo(
    () => ({ ...actions, scan, panel, replay, caption, twinMounted }),
    [actions, scan, panel, replay, caption, twinMounted],
  );
  return (
    <Stage.Provider value={stage}>
      <div ref={root} className="@container/replay">
        {/* Your Day pins the stage beside (or above) everything after it (globals.css). */}
        <div className="twin-workspace" data-view={view}>
          <div className="twin-workspace-grid mt-6" hidden={!active}>
            <div
              data-twin-hero-stage=""
              role={view === "day" ? "region" : undefined}
              aria-label={view === "day" ? YOUR_DAY_COPY.viewerRegion : undefined}
              className="twin-hero-stage wearables-hero"
            >
              <div
                ref={setScan}
                className="twin-hero-layer twin-hero-scan"
                inert={view !== "twin" || !active}
              />
              {(day !== null || (hasTwinFrame && dayLoading)) && (
                <div
                  className="twin-hero-layer twin-hero-atlas"
                  data-front={showAtlas || undefined}
                  data-sweep={sweep ?? undefined}
                  ref={atlasLayer}
                  data-preparing={hasTwinFrame && atlas !== "ready" ? "" : undefined}
                  inert={!showAtlas || !dayReady}
                >
                  <YourDayViewer
                    embedded
                    showStatus={!hasTwinFrame}
                    handoff={handoff}
                    bodySex={bodySex ?? null}
                    holdAtlas={bodySex === undefined}
                    atlasRetryRequest={atlasRetry}
                    onAvailability={actions.atlasAvailability}
                    {...(view === "day" && active
                      ? day
                      : sweep === "away"
                        ? leaving
                        : EMPTY)}
                  />
                </div>
              )}
              {view === "day" &&
                dayReady &&
                hasTwinFrame &&
                replayUiReady &&
                (atlas === "unavailable" || atlas === "failed") && (
                  <p
                    role="status"
                    className="bg-card text-card-foreground absolute inset-x-2 bottom-2 z-10 rounded-md p-2 text-xs"
                  >
                    {TWIN_HERO_COPY.referenceUnavailable}
                    {/* Only a failed load can be tried again; no WebGL cannot. */}
                    {atlas === "failed" && (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="underline"
                          onClick={() => setAtlasRetry((value) => value + 1)}
                        >
                          {TWIN_HERO_COPY.retry}
                        </button>
                      </>
                    )}
                  </p>
                )}
              {/* Over the stage, so the caption shows with the body and the view never moves for it. */}
              <div
                ref={setCaption}
                className="pointer-events-none absolute inset-x-2 bottom-2 z-10"
                hidden={view !== "day"}
              />
            </div>
            <div className="twin-workspace-side flex min-w-0 flex-col gap-2">
              {panelHeader}
              <div ref={setPanel} className="flex min-h-0 min-w-0 flex-1 flex-col" />
            </div>
          </div>
          {children}
        </div>
        {/* After the workspace, so on Your Day it can stick to the bottom over all of it. */}
        <div ref={setReplay} className="twin-replay-slot" hidden={!dayReady} />
      </div>
    </Stage.Provider>
  );
}

export function TwinWorkspacePanel({ children }: Readonly<{ children: ReactNode }>) {
  const stage = useContext(Stage);
  return stage ? stage.panel && createPortal(children, stage.panel) : children;
}

export function TwinStageCaption({ children }: Readonly<{ children: ReactNode }>) {
  const stage = useContext(Stage);
  return stage ? stage.caption && createPortal(children, stage.caption) : children;
}

export function TwinWorkspaceReplay({ children }: Readonly<{ children: ReactNode }>) {
  const stage = useContext(Stage);
  return stage ? stage.replay && createPortal(children, stage.replay) : children;
}

export function TwinHeroViewport({
  children,
  readCamera,
}: Readonly<{ children: ReactNode; readCamera: () => ScanCameraHandoff | null }>) {
  const stage = useContext(Stage);
  const register = stage?.register;
  const setScanCamera = stage?.setScanCamera;
  useLayoutEffect(() => register?.("twin"), [register]);
  useLayoutEffect(() => {
    setScanCamera?.(readCamera);
    return () => setScanCamera?.(null);
  }, [readCamera, setScanCamera]);
  return stage ? stage.scan && createPortal(children, stage.scan) : children;
}

/** Shares Your Twin's body sex with Your Day; null when the body's is not known. */
export function useTwinHeroBodySex(sex: BodySex | null) {
  const setBodySex = useContext(Stage)?.setBodySex;
  useLayoutEffect(() => {
    if (!setBodySex) return;
    setBodySex(sex);
    return () => setBodySex(undefined);
  }, [setBodySex, sex]);
}

/**
 * Your Day's own reading of Your Twin's body, for when Your Twin is not
 * mounted (a direct open or reload of Your Day): the same subject and
 * synthetic person Your Twin would start on (your-day-body-sex.ts).
 */
export function TwinHeroDayBody({
  bodyLoopConfigured,
}: Readonly<{ bodyLoopConfigured: boolean }>) {
  const stage = useContext(Stage);
  const setDayBodySex = stage?.setDayBodySex;
  const twinMounted = stage?.twinMounted ?? false;
  const person = useTwinPerson();
  const subjectId = person?.subjectId;
  const personRef = person?.demoPersonRef;
  useEffect(() => {
    if (!setDayBodySex || twinMounted) return;
    let cancelled = false;
    void Promise.all([
      loadSubjects({
        bodyLoopConfigured,
        fetchSubjects: () =>
          fetch("/api/vitronic/subjects").then((response) =>
            response.ok ? response.json() : null,
          ),
      }).catch(() => []),
      loadCohortPeople(),
    ]).then(([subjects, people]) => {
      if (cancelled) return;
      setDayBodySex(freshTwinBodySex({ subjects, subjectId, people, personRef }));
    });
    return () => {
      cancelled = true;
    };
  }, [bodyLoopConfigured, personRef, setDayBodySex, subjectId, twinMounted]);
  return null;
}

export function TwinHeroDayPending({ children }: Readonly<{ children: ReactNode }>) {
  const register = useContext(Stage)?.register;
  useLayoutEffect(() => register?.("day-loading"), [register]);
  return (
    <TwinWorkspacePanel>
      <p role="status" className="text-muted-foreground p-2 text-sm">
        {children}
      </p>
    </TwinWorkspacePanel>
  );
}

export function TwinHeroDayViewer(effects: ViewerEffects) {
  const stage = useContext(Stage);
  const register = stage?.register;
  const update = stage?.dayEffects;
  const {
    playing,
    glowCues,
    organCues,
    reducedMotion,
    bpm,
    particles,
    particleRetry,
    onParticleStatus,
    showVitals,
    cameraRequest,
    organ,
    onOrgan,
    onClearOrgan,
    onOrganAtlas,
    onApart,
  } = effects;
  useLayoutEffect(() => {
    const unregister = register?.("day");
    return () => {
      unregister?.();
      update?.(EMPTY);
    };
  }, [register, update]);
  useLayoutEffect(() => {
    update?.({
      playing,
      glowCues,
      organCues,
      reducedMotion,
      bpm,
      particles,
      particleRetry,
      onParticleStatus,
      showVitals,
      cameraRequest,
      organ,
      onOrgan,
      onClearOrgan,
      onOrganAtlas,
      onApart,
    });
  }, [
    update,
    playing,
    glowCues,
    organCues,
    reducedMotion,
    bpm,
    particles,
    particleRetry,
    onParticleStatus,
    showVitals,
    cameraRequest,
    organ,
    onOrgan,
    onClearOrgan,
    onOrganAtlas,
    onApart,
  ]);
  return stage ? null : <YourDayViewer {...effects} />;
}
