/**
 * The scan page's View and organ picking as plain rules, so they can be tested without a
 * browser. The viewer applies them; focus moves only where these say.
 */

import {
  type Plane,
  PLANES,
  polygonArea,
  type ScanManifest,
  type ScanOutlines,
} from "./manifest";

/** The slice where an organ's outline covers the most area, or null if it is never outlined. */
export const biggestSlice = (
  outlines: ScanOutlines,
  plane: Plane,
  key: string,
): number | null => {
  let best: number | null = null;
  let bestArea = 0;
  for (const [slice, organs] of Object.entries(outlines[plane] ?? {})) {
    const area = (organs[key] ?? []).reduce((sum, poly) => sum + polygonArea(poly), 0);
    if (area > bestArea) {
      bestArea = area;
      best = Number(slice);
    }
  }
  return best;
};

/**
 * Picking an organ selects it and jumps to the slice where it is largest (no jump while the
 * outlines are not loaded, or where it is never outlined); picking it again lets it go and
 * stays on the slice.
 */
export const pickOrgan = (
  selected: string | null,
  key: string,
  outlines: ScanOutlines | null,
  plane: Plane,
): { selected: string | null; slice: number | null } =>
  selected === key
    ? { selected: null, slice: null }
    : {
        selected: key,
        slice: outlines === null ? null : biggestSlice(outlines, plane, key),
      };

/**
 * Where someone is in a scan. The page that shows the scan holds it, so the picture, the
 * panel and whatever else is on that page agree. `organ` is the scan's own key
 * ("kidney_left"), so the side is kept where the body knows only "kidney".
 */
export type ScanPlace = Readonly<{
  organ: string | null;
  plane: Plane;
  /** The slice shown in each direction; each keeps its own. */
  slices: Readonly<Record<Plane, number>>;
}>;

/** The middle slice of the first direction, with the twin's organ picked if the scan has it. */
export const startPlace = (
  manifest: Pick<ScanManifest, "organs" | "planes">,
  twinOrgan: string | null,
): ScanPlace => ({
  organ:
    manifest.organs.find((o) => twinOrgan !== null && o.twin_organ === twinOrgan)?.key ??
    null,
  plane: PLANES.find((plane) => manifest.planes[plane] !== undefined) ?? "axial",
  slices: {
    axial: Math.floor((manifest.planes.axial?.count ?? 1) / 2),
    coronal: Math.floor((manifest.planes.coronal?.count ?? 1) / 2),
  },
});

/** The same place on another slice, in the direction shown unless another is named. */
export const atSlice = (
  place: ScanPlace,
  slice: number,
  plane: Plane = place.plane,
): ScanPlace => ({ ...place, slices: { ...place.slices, [plane]: slice } });

/** The place after an organ is picked, by the rule of `pickOrgan`. */
export const afterPick = (
  place: ScanPlace,
  key: string,
  outlines: ScanOutlines | null,
): ScanPlace => {
  const { selected, slice } = pickOrgan(place.organ, key, outlines, place.plane);
  const next = { ...place, organ: selected };
  return slice === null ? next : atSlice(next, slice);
};

/** Organs whole in the scan whose outline reaches the first or last axial slice shown. */
export const partlyShown = (
  outlines: ScanOutlines | null,
  count: number | undefined,
): ReadonlySet<string> => {
  const axial = outlines?.axial;
  if (!axial || count === undefined) return new Set();
  return new Set([
    ...Object.keys(axial["0"] ?? {}),
    ...Object.keys(axial[String(count - 1)] ?? {}),
  ]);
};

/** What turns the panel: the View button, the ‹ back button, or Escape. */
export type ViewPress = "view" | "back" | "escape";

/**
 * View after a press, and where focus goes: opening puts it on ‹; closing (the View button
 * again, ‹ or Escape) puts it back on the View button. Escape with View closed does nothing.
 */
export const viewAfter = (
  open: boolean,
  press: ViewPress,
): { open: boolean; focus: "back" | "view-button" | null } => {
  if (press === "view" && !open) return { open: true, focus: "back" };
  if (!open) return { open: false, focus: null };
  return { open: false, focus: "view-button" };
};

/**
 * Escape closes View when it is open, from inside the View face or from the View button,
 * unless something else already handled it.
 */
export const escapeClosesView = (
  event: Readonly<{ key: string; defaultPrevented: boolean }>,
  viewOpen: boolean,
): boolean => viewOpen && event.key === "Escape" && !event.defaultPrevented;
