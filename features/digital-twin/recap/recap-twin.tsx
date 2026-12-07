"use client";

import dynamic from "next/dynamic";

import { type TwinCapture } from "../day/your-day-viewer";

import { RECAP_COPY as COPY } from "./recap-copy";

/**
 * Your twin on a recap card (#1018): the Your Day viewer itself, never a
 * new body. Organs only, no ghost body; on the heart card its heart beats at
 * the period's resting rate and the camera frames it. Loaded only when its
 * card is on screen, so a phone holds one twin at a time; the viewer's own
 * context-loss and demand frameloop handle memory and pacing. With reduced
 * motion the heart stays still.
 */

const YourDayViewer = dynamic(
  () => import("../day/your-day-viewer").then((mod) => mod.YourDayViewer),
  { ssr: false, loading: () => <div className="body-stage" /> },
);

export const RecapTwin = ({
  live,
  reduced,
  bpm = null,
  size = "large",
  turn = false,
  onCapture,
}: Readonly<{
  live: boolean;
  reduced: boolean;
  /** Beats the twin's heart and frames it. */
  bpm?: number | null;
  size?: "large" | "small";
  /** Turns slowly, about once in 40 s; never under reduced motion. */
  turn?: boolean;
  /** The closing card hands its twin's capture to Save. */
  onCapture?: (capture: TwinCapture | null) => void;
}>) => (
  <div className="recap-twin" data-size={size} aria-label={COPY.twinLabel} role="img">
    {live ? (
      <YourDayViewer
        playing={bpm !== null}
        reducedMotion={reduced}
        bpm={bpm}
        showVitals={bpm !== null}
        autoRotate={turn}
        onCapture={onCapture}
        cameraRequest={
          bpm !== null ? { chartId: "resting_heart_rate", region: "heart" } : undefined
        }
      />
    ) : (
      <div className="body-stage" />
    )}
  </div>
);
