"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import {
  YourDayViewer,
  type ViewerEffects,
  type ViewerAvailability,
} from "./day/your-day-viewer";
import { TWIN_HERO_COPY } from "./twin-page-copy";

type View = "twin" | "day";
type Dock = View | "day-loading";
type Docks = Record<Dock, HTMLElement | null>;

const Stage = createContext<{
  scan: HTMLDivElement | null;
  dock: (slot: Dock, node: HTMLElement) => () => void;
  dayEffects: (effects: ViewerEffects) => void;
} | null>(null);

const EMPTY: ViewerEffects = {};

export function TwinHeroStage({
  view,
  enabled,
  children,
}: Readonly<{ view: View; enabled: boolean; children: ReactNode }>) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [docks, setDocks] = useState<Docks>({
    twin: null,
    day: null,
    "day-loading": null,
  });
  const [scan, setScan] = useState<HTMLDivElement | null>(null);
  const [day, setDay] = useState<ViewerEffects | null>(null);
  const [visibleView, setVisibleView] = useState<View | null>(null);
  const [atlas, setAtlas] = useState<ViewerAvailability>("loading");
  const [dayArrived, setDayArrived] = useState(false);
  const [dayUiReady, setDayUiReady] = useState(false);

  // Store slots separately so unmounting one route cannot clear the other route's slot.
  const [actions] = useState(() => ({
    dock: (target: Dock, node: HTMLElement) => {
      setDocks((current) => ({ ...current, [target]: node }));
      return () => {
        setDocks((current) =>
          current[target] === node ? { ...current, [target]: null } : current,
        );
      };
    },
    dayEffects: setDay,
  }));

  const slidingToDay = view === "day" && docks.twin !== null;
  const dock = enabled
    ? (docks[view] ?? (slidingToDay ? docks["day-loading"] : null))
    : null;
  const liveDayDock = view === "day" && dock !== null && dock === docks.day;
  useLayoutEffect(() => {
    if (view === "twin") {
      setDayArrived(false);
      setDayUiReady(false);
    }
    const slot = dock;
    const parent = root.current;
    const element = stage.current;
    if (!slot || !parent || !element) return;
    let revision = 0;
    let lastMeasurement = "";
    const measure = () => {
      const bounds = slot.getBoundingClientRect();
      const origin = parent.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const position = {
        left: `${bounds.left - origin.left}px`,
        top: `${bounds.top - origin.top}px`,
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
      };
      const measurement = Object.values(position).join(",");
      if (measurement === lastMeasurement) return;
      lastMeasurement = measurement;
      Object.assign(element.style, position);
      // Move the clipping frame, not the WebGL buffers. Resizing a buffer
      // every frame can clear it before the demand-driven renderer draws again.
      element.style.setProperty(`--hero-${view}-width`, position.width);
      element.style.setProperty(`--hero-${view}-height`, position.height);
      if (!liveDayDock || !slidingToDay) return;

      // Wait for the actual dock, even if it replaced the loading dock mid-move.
      const current = ++revision;
      const motion = element.getAnimations();
      if (motion.length === 0) setDayArrived(true);
      else {
        void Promise.allSettled(motion.map((animation) => animation.finished)).then(
          () => {
            if (current === revision) setDayArrived(true);
          },
        );
      }
    };
    measure();
    setVisibleView(view);
    const observer = new ResizeObserver(measure);
    // A replay header wrapping can move the slot without resizing it.
    for (let node: HTMLElement | null = slot; node; node = node.parentElement) {
      observer.observe(node);
      if (node === parent) break;
    }
    return () => {
      revision++;
      observer.disconnect();
    };
  }, [dock, view, liveDayDock, slidingToDay]);

  const active = dock !== null;
  const revealDay = slidingToDay && liveDayDock && dayArrived;
  useLayoutEffect(() => {
    if (!revealDay || !root.current) return;
    // Wait for the entrance animations, not ongoing chart or replay motion.
    const entrances = Array.from(root.current.querySelectorAll(".twin-hero-day-ui"))
      .flatMap((element) => element.getAnimations())
      .filter(
        (animation) =>
          animation instanceof CSSAnimation &&
          animation.animationName === "twin-hero-chrome-in",
      );
    if (entrances.length === 0) {
      setDayUiReady(true);
      return;
    }
    let waiting = true;
    void Promise.allSettled(entrances.map((animation) => animation.finished)).then(() => {
      if (waiting) setDayUiReady(true);
    });
    return () => {
      waiting = false;
    };
  }, [revealDay]);

  const showAtlas =
    view === "day" &&
    liveDayDock &&
    visibleView === "day" &&
    (!slidingToDay || (revealDay && dayUiReady && atlas === "ready"));
  return (
    <Stage.Provider value={{ ...actions, scan }}>
      <div
        ref={root}
        className="relative"
        data-twin-hero-day={
          slidingToDay ? (revealDay ? "arrived" : "pending") : undefined
        }
      >
        {children}
        <div
          ref={stage}
          data-twin-hero-stage=""
          data-positioned={visibleView !== null || undefined}
          data-active={active || undefined}
          aria-hidden={!active}
          className="twin-hero-stage wearables-hero"
        >
          <div
            ref={setScan}
            className="twin-hero-layer twin-hero-scan"
            inert={view !== "twin" || !active}
          />
          {(day !== null || (slidingToDay && dock !== null)) && (
            <div
              className="twin-hero-layer twin-hero-atlas"
              data-front={showAtlas || undefined}
              data-preparing={slidingToDay && atlas !== "ready" ? "" : undefined}
              inert={!showAtlas || !active}
            >
              <YourDayViewer
                embedded
                showStatus={!slidingToDay}
                onAvailability={setAtlas}
                {...(view === "day" && active ? day : EMPTY)}
              />
            </div>
          )}
          {revealDay && dayUiReady && atlas === "unavailable" && (
            <p
              role="status"
              className="bg-card text-card-foreground absolute inset-x-2 bottom-2 z-10 rounded-md p-2 text-xs"
            >
              {TWIN_HERO_COPY.referenceUnavailable}
            </p>
          )}
        </div>
      </div>
    </Stage.Provider>
  );
}

export function TwinHeroViewport({
  children,
  compact,
}: Readonly<{ children: ReactNode; compact: boolean }>) {
  const stage = useContext(Stage);
  const node = useRef<HTMLDivElement>(null);
  const register = stage?.dock;
  useLayoutEffect(() => {
    if (node.current) return register?.("twin", node.current);
  }, [register]);
  return stage ? (
    <>
      <div
        ref={node}
        className={compact ? "twin-hero-viewport" : "twin-viewport-size"}
        aria-hidden="true"
      />
      {stage.scan && createPortal(children, stage.scan)}
    </>
  ) : (
    children
  );
}

export function TwinHeroDayPending({ children }: Readonly<{ children: ReactNode }>) {
  const register = useContext(Stage)?.dock;
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (node.current) return register?.("day-loading", node.current);
  }, [register]);
  return (
    <div role="status" className="@container/replay mt-6 space-y-2">
      <span className="sr-only">{children}</span>
      <div aria-hidden="true" className="h-10" />
      <div
        aria-hidden="true"
        className="grid gap-4 @2xl/replay:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
      >
        <div className="border border-transparent p-2">
          <div ref={node} className="min-h-98 sm:min-h-130" />
        </div>
      </div>
    </div>
  );
}

export function TwinHeroDayViewer(effects: ViewerEffects) {
  const stage = useContext(Stage);
  const node = useRef<HTMLDivElement>(null);
  const register = stage?.dock;
  const update = stage?.dayEffects;
  const { playing, reducedMotion, bpm, glucose, showVitals, cameraRequest } = effects;
  useLayoutEffect(() => {
    if (!node.current) return;
    const unregister = register?.("day", node.current);
    return () => {
      unregister?.();
      update?.(EMPTY);
    };
  }, [register, update]);
  useLayoutEffect(() => {
    update?.({ playing, reducedMotion, bpm, glucose, showVitals, cameraRequest });
  }, [update, playing, reducedMotion, bpm, glucose, showVitals, cameraRequest]);
  return stage ? (
    <div ref={node} aria-hidden="true" className="min-h-98 flex-1 sm:min-h-130" />
  ) : (
    <YourDayViewer {...effects} />
  );
}
