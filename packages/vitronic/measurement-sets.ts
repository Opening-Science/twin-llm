import { type MeasurementCollection } from "./paths";

/** A scan's measurement sets, under the names a snapshot stores them by. */
export type VitronicMeasurementSets = Readonly<{
  height?: unknown;
  distance?: unknown;
  angle?: unknown;
  axis?: unknown;
  cross_section?: unknown;
  marker?: unknown;
  properties?: unknown;
}>;

/** The scanner's collection names (its API and its file export) to a snapshot's. */
export const COLLECTION_TO_SCOPE: Readonly<
  Record<MeasurementCollection, keyof VitronicMeasurementSets>
> = {
  heights: "height",
  distances: "distance",
  angles: "angle",
  axes: "axis",
  crosssections: "cross_section",
  markers: "marker",
  properties: "properties",
};
