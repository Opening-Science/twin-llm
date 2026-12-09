"use client";

import {
  createContext,
  useContext,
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

type View = "twin" | "day";
type Layer = View | "day-loading";

const Stage = createContext<{
  scan: HTMLDivElement | null;
  panel: HTMLDivElement | null;
  replay: HTMLDivElement | null;
  register: (layer: Layer) => () => void;
  dayEffects: (effects: ViewerEffects) => void;
  setScanCamera: (read: (() => ScanCameraHandoff | null) | null) => void;
} | null>(null);

const EMPTY: ViewerEffects = {};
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
  const [day, setDay] = useState<ViewerEffects | null>(null);
  const [handoff, setHandoff] = useState<ScanCameraHandoff | null>(null);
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
  // Stable across seeks: a 3D canvas below re-renders whenever a context above it changes.
  const stage = useMemo(
    () => ({ ...actions, scan, panel, replay }),
    [actions, scan, panel, replay],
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
                  data-preparing={hasTwinFrame && atlas !== "ready" ? "" : undefined}
                  inert={!showAtlas || !dayReady}
                >
                  <YourDayViewer
                    embedded
                    showStatus={!hasTwinFrame}
                    handoff={handoff}
                    onAvailability={actions.atlasAvailability}
                    {...(view === "day" && active ? day : EMPTY)}
                  />
                </div>
              )}
              {view === "day" &&
                dayReady &&
                hasTwinFrame &&
                replayUiReady &&
                atlas === "unavailable" && (
                  <p
                    role="status"
                    className="bg-card text-card-foreground absolute inset-x-2 bottom-2 z-10 rounded-md p-2 text-xs"
                  >
                    {TWIN_HERO_COPY.referenceUnavailable}
                  </p>
                )}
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
    reducedMotion,
    bpm,
    particles,
    particleRetry,
    onParticleStatus,
    showVitals,
    cameraRequest,
    switchAtlasOnPlay,
    organ,
    onOrgan,
    onClearOrgan,
    onOrganAtlas,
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
      reducedMotion,
      bpm,
      particles,
      particleRetry,
      onParticleStatus,
      showVitals,
      cameraRequest,
      switchAtlasOnPlay,
      organ,
      onOrgan,
      onClearOrgan,
      onOrganAtlas,
    });
  }, [
    update,
    playing,
    reducedMotion,
    bpm,
    particles,
    particleRetry,
    onParticleStatus,
    showVitals,
    cameraRequest,
    switchAtlasOnPlay,
    organ,
    onOrgan,
    onClearOrgan,
    onOrganAtlas,
  ]);
  return stage ? null : <YourDayViewer {...effects} />;
}
