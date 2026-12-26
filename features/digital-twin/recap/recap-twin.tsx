"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";

import { type ViewerAvailability } from "../day/your-day-viewer";

import { useRecapCopy } from "./recap-copy-context";
import { NOTHING_SHOWN, type TwinShown } from "../kiosk/twin-shown";
import { RecapCredits, recapShown } from "./recap-credit";
import { connectTwin, createTwinReporter, type TwinPicture } from "./recap-twin-capture";

/**
 * Your twin on a recap card (#1018), from the views the site already has,
 * never a new body:
 *
 * - "body": Your Twin's two layers as the kiosk shows them, the synthetic
 *   demo body's surface over its organs, turning slowly from the front.
 *   It opens the story sweeping down from the surface to the organs, and
 *   closes it sweeping back up: the Body ↔ Organs sweep from #985, not a
 *   new one. With reduced motion it shows where the sweep ends.
 * - "organs": the Your Day viewer, organs only; on the heart card its heart
 *   beats at the period's resting rate and the camera frames it.
 *
 * Loaded only when its card is on screen, so a phone holds one twin at a
 * time; each view's own context-loss and demand frameloop handle memory.
 */

const KioskTwin = dynamic(
  () => import("../kiosk/kiosk-twin").then((mod) => mod.KioskTwin),
  {
    ssr: false,
  },
);

const YourDayViewer = dynamic(
  () => import("../day/your-day-viewer").then((mod) => mod.YourDayViewer),
  { ssr: false, loading: () => <div className="body-stage" /> },
);

/**
 * The demo body's surface from the front, rendered from this view: shown
 * straight away so the opening card is never empty while the twin loads.
 */
const TWIN_SURFACE_STILL = "/recap/twin-surface.png";

/** How long the surface (or the organs) holds before the sweep runs. */
const SWEEP_HOLD_MS = 1600;

type Layer = "surface" | "organs";

/**
 * The body's layer: the start until the organs have loaded and a hold has
 * passed, then the end; the end at once with reduced motion.
 */
const useSweep = (sweep: "down" | "up" | undefined, live: boolean, reduced: boolean) => {
  const start: Layer = sweep === "up" ? "organs" : "surface";
  const end: Layer = sweep === "down" ? "organs" : "surface";
  const [loaded, setLoaded] = useState(false);
  const [swept, setSwept] = useState(false);
  const onAnatomyReady = useCallback(() => setLoaded(true), []);
  useEffect(() => {
    if (!live || reduced || sweep === undefined || !loaded) return;
    const timer = window.setTimeout(() => setSwept(true), SWEEP_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [live, reduced, sweep, loaded]);
  const layer: Layer = sweep === undefined ? "surface" : reduced || swept ? end : start;
  return { layer, onAnatomyReady };
};

export const RecapTwin = ({
  live,
  reduced,
  view = "organs",
  onAvailability,
  bpm = null,
  size = "large",
  sweep,
  onCapture,
  bodyUrl = null,
  clip,
  label,
}: Readonly<{
  live: boolean;
  reduced: boolean;
  view?: "body" | "organs";
  /** The organs view says when it has drawn, so the card's timer can wait for it. */
  onAvailability?: (availability: ViewerAvailability) => void;
  /** Beats the organs view's heart and frames it. */
  bpm?: number | null;
  size?: "large" | "small";
  /** The body view's sweep: down to the organs, or back up to the surface. */
  sweep?: "down" | "up";
  /** The closing card hands its twin's front-facing capture to Save. */
  onCapture?: (twin: TwinPicture) => void;
  /**
   * The person's own scan for the body view, in personal mode; null keeps
   * the demo body. A scan stays on its surface: the sweep is the demo's.
   */
  bodyUrl?: string | null;
  /** The body view's motion clip (the Walking and running card); never on a scan. */
  clip?: "walk" | "run" | null;
  /** What the twin shows, for screen readers, when it is more than the twin. */
  label?: string;
}>) => {
  const { layer, onAnatomyReady } = useSweep(bodyUrl ? undefined : sweep, live, reduced);
  // Save gets the twin with whether it moves, as the drawing reports it, and
  // a twin that is gone when the card leaves (recap-twin-capture.ts).
  const [reporter] = useState(createTwinReporter);
  useEffect(
    () => (onCapture ? connectTwin(reporter, onCapture) : undefined),
    [reporter, onCapture],
  );
  const [viewerReady, setViewerReady] = useState(false);
  const onViewer = useCallback(
    (availability: ViewerAvailability) => {
      setViewerReady(availability === "ready");
      onAvailability?.(availability);
    },
    [onAvailability],
  );
  // The demo body's still, there at once and faded out under the live twin.
  const still = view === "body" && sweep !== "up" && bodyUrl === null;
  // What the live body view draws; a card that is not live draws only the still.
  const [drawn, setDrawn] = useState<TwinShown>(NOTHING_SHOWN);
  const shown = recapShown({
    view,
    still,
    twin: live ? drawn : NOTHING_SHOWN,
    viewerReady: live && viewerReady,
  });
  const COPY = useRecapCopy();
  const twin = (
    <div
      className="recap-twin"
      data-size={size}
      data-view={view}
      aria-label={label ?? COPY.twinLabel}
      role="img"
    >
      {!live ? (
        <div className="body-stage" />
      ) : view === "body" ? (
        <KioskTwin
          bodyUrl={bodyUrl}
          layer={layer}
          onAnatomyReady={onAnatomyReady}
          onAtlas={onCapture ? reporter.atlas : undefined}
          onShown={setDrawn}
          onCapture={onCapture ? reporter.capture : undefined}
          onSweepRest={onCapture ? reporter.rest : undefined}
          onSweepShows={onCapture ? reporter.shows : undefined}
          onDrawn={onCapture ? reporter.drawn : undefined}
          clip={clip}
          // Recap keeps the atlas Your Twin shows for the body.
          hraOrgans={false}
        />
      ) : (
        <YourDayViewer
          organView={false}
          playing={bpm !== null}
          reducedMotion={reduced}
          onAvailability={onViewer}
          bpm={bpm}
          showVitals={bpm !== null}
          cameraRequest={
            bpm !== null ? { chartId: "resting_heart_rate", region: "heart" } : undefined
          }
        />
      )}
      {still ? (
        // The surface at once, faded out once the live twin has loaded (as the globe's still is).
        // A local PNG over a canvas; next/image would add a wrapper and nothing else.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={TWIN_SURFACE_STILL} alt="" className="recap-twin-still" />
      ) : null}
    </div>
  );
  return (
    <>
      {twin}
      <RecapCredits
        shown={shown}
        lines={sweep !== undefined && bodyUrl === null ? 2 : 1}
      />
    </>
  );
};
