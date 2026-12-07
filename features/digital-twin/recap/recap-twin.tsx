"use client";

import dynamic from "next/dynamic";

import { type TwinCapture } from "../kiosk/kiosk-twin";

import { RECAP_COPY as COPY } from "./recap-copy";

/**
 * Your twin on a recap card (#1018), from the views the site already has,
 * never a new body:
 *
 * - "body": Your Twin's two layers as the kiosk shows them, the synthetic
 *   demo body's surface over its organs, turning slowly from the front.
 *   It opens and closes the story.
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

export const RecapTwin = ({
  live,
  reduced,
  view = "organs",
  bpm = null,
  size = "large",
  onCapture,
}: Readonly<{
  live: boolean;
  reduced: boolean;
  view?: "body" | "organs";
  /** Beats the organs view's heart and frames it. */
  bpm?: number | null;
  size?: "large" | "small";
  /** The closing card hands its twin's front-facing capture to Save. */
  onCapture?: (capture: TwinCapture | null) => void;
}>) => (
  <div
    className="recap-twin"
    data-size={size}
    data-view={view}
    aria-label={COPY.twinLabel}
    role="img"
  >
    {!live ? (
      <div className="body-stage" />
    ) : view === "body" ? (
      <KioskTwin onCapture={onCapture} />
    ) : (
      <YourDayViewer
        playing={bpm !== null}
        reducedMotion={reduced}
        bpm={bpm}
        showVitals={bpm !== null}
        cameraRequest={
          bpm !== null ? { chartId: "resting_heart_rate", region: "heart" } : undefined
        }
      />
    )}
  </div>
);
