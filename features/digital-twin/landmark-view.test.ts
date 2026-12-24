import { describe, expect, test } from "bun:test";

import { type StoredMarker, type StoredMeasure } from "@/packages/vitronic/geometry";

import {
  choiceFor,
  LANDMARKS_START,
  landmarkView,
  type ScanChoice,
} from "./landmark-view";

/** Synthetic rows, no person's data. */
const marker = (path: string, source: StoredMarker["source"] = "auto"): StoredMarker =>
  ({ path, label: path, group: "torso", source, position: [0, 1, 0] }) as StoredMarker;
const measure = (
  path: string,
  kind: StoredMeasure["kind"] = "distance",
): StoredMeasure => ({
  kind,
  path,
  label: path,
  value: 1,
  unit: "cm",
  markerRefs: [],
  positions: [
    [0, 1, 0],
    [0, 1.2, 0],
  ],
});

const all = {
  markers: [marker("m/a"), marker("m/b", "custom")],
  measures: [measure("d/a"), measure("h/a", "height")],
};
// The tick boxes keep only automatic markers and distances.
const shown = { markers: [all.markers[0]!], measures: [all.measures[0]!] };
const view = (over: Partial<Parameters<typeof landmarkView>[0]> = {}) =>
  landmarkView({
    kind: "scan",
    apart: false,
    landmarksOn: true,
    shown,
    all,
    chosen: null,
    ...over,
  });

describe("landmarks on a scan", () => {
  test("a scan opens with Landmarks off and shows nothing", () => {
    expect(LANDMARKS_START).toBe(false);
    expect(view({ landmarksOn: LANDMARKS_START })).toEqual({
      on: false,
      markers: [],
      measures: [],
    });
  });

  test("Landmarks on shows what the tick boxes keep, as before", () => {
    expect(view()).toEqual({ on: true, ...shown });
  });

  test("with Landmarks off, a row chosen in the Markers or Measurements tab still shows on its own", () => {
    expect(view({ landmarksOn: false, chosen: "m/b" })).toEqual({
      on: true,
      markers: [all.markers[1]!],
      measures: [],
    });
    expect(view({ landmarksOn: false, chosen: "h/a" })).toEqual({
      on: true,
      markers: [],
      measures: [all.measures[1]!],
    });
    expect(view({ landmarksOn: false, chosen: "gone" }).on).toBe(false);
  });

  test("taking the scan apart hides everything, and back at 0 it is as it was", () => {
    expect(view({ apart: true }).on).toBe(false);
    expect(view({ apart: true, landmarksOn: false, chosen: "m/a" }).on).toBe(false);
    expect(view({ apart: false })).toEqual({ on: true, ...shown });
    expect(view({ apart: false, landmarksOn: false }).on).toBe(false);
  });

  test("never on the demo body", () => {
    expect(view({ kind: "demo" }).on).toBe(false);
    expect(view({ kind: "demo", landmarksOn: false, chosen: "m/a" }).on).toBe(false);
  });

  test("scan A with Landmarks on and a row chosen; scan B opens without either", () => {
    const landmarks: ScanChoice<boolean> = { scan: "person:scan-a", value: true };
    const chosen: ScanChoice<string | null> = { scan: "person:scan-a", value: "m/a" };
    expect(choiceFor(landmarks, "person:scan-a", LANDMARKS_START)).toBe(true);
    expect(choiceFor(chosen, "person:scan-a", null)).toBe("m/a");
    expect(choiceFor(landmarks, "person:scan-b", LANDMARKS_START)).toBe(false);
    expect(choiceFor(chosen, "person:scan-b", null)).toBeNull();
    expect(choiceFor(landmarks, "other:scan-a", LANDMARKS_START)).toBe(false);
  });
});
