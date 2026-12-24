import { type StoredMarker, type StoredMeasure } from "@/packages/vitronic/geometry";

import { scanOverlaysOn } from "./anatomy/take-apart-store";

/** Off when a scan opens: the scan shows clean until Landmarks is pressed. */
export const LANDMARKS_START = false;

/**
 * A choice made for one scan (Landmarks on, a chosen row): another person or
 * scan opens with the default again, so scan B never inherits scan A's.
 */
export type ScanChoice<T> = Readonly<{ scan: string; value: T }> | null;

export const choiceFor = <T>(choice: ScanChoice<T>, scan: string, fallback: T): T =>
  choice !== null && choice.scan === scan ? choice.value : fallback;

export type LandmarkView = Readonly<{
  /** Whether any marker, line or name is drawn on the body. */
  on: boolean;
  markers: readonly StoredMarker[];
  measures: readonly StoredMeasure[];
}>;

const NOTHING: LandmarkView = { on: false, markers: [], measures: [] };

/**
 * What the scan shows of its markers and measurements. With Landmarks on: the
 * rows its tick boxes keep (`shown`). With Landmarks off: nothing, except the
 * one row chosen in the Markers or Measurements tab (from `all`, so the tab
 * always does something). Never on the demo body, and never while the scan is
 * taken apart; the choices come back as they were at 0.
 */
export const landmarkView = (input: {
  kind: "scan" | "demo";
  apart: boolean;
  landmarksOn: boolean;
  shown: Readonly<{
    markers: readonly StoredMarker[];
    measures: readonly StoredMeasure[];
  }>;
  all: Readonly<{ markers: readonly StoredMarker[]; measures: readonly StoredMeasure[] }>;
  chosen: string | null;
}): LandmarkView => {
  if (!scanOverlaysOn(input.kind, input.apart)) return NOTHING;
  if (input.landmarksOn) return { on: true, ...input.shown };
  if (input.chosen === null) return NOTHING;
  const markers = input.all.markers.filter((row) => row.path === input.chosen);
  const measures = input.all.measures.filter((row) => row.path === input.chosen);
  return markers.length + measures.length > 0 ? { on: true, markers, measures } : NOTHING;
};
