/**
 * The scan page's View and organ picking as plain rules, so they can be tested without a
 * browser. The viewer applies them; focus moves only where these say.
 */

import { TWIN_FOCUS_ORGANS, type TwinFocusOrgan } from "@/packages/anatomy/twin-focus";

import {
  isAbsent,
  type Plane,
  PLANES,
  polygonArea,
  type ScanManifest,
  type ScanOrgan,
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
  /**
   * The organ was picked before the outlines were read, and the reader has not moved since:
   * its largest slice is still to be shown.
   */
  jumpDue?: true | undefined;
}>;

/** The scan's own key for an organ of the body: one that is in the scan before one that is not. */
const scanOrganFor = (
  organs: readonly ScanOrgan[],
  twinOrgan: string | null,
): ScanOrgan | null => {
  if (twinOrgan === null) return null;
  const same = organs.filter((organ) => organ.twin_organ === twinOrgan);
  return same.find((organ) => !isAbsent(organ)) ?? same[0] ?? null;
};

/** The organ part of a place: the jump to its slice waits while there are no outlines. */
const picked = (organ: string | null, outlines: ScanOutlines | null) => ({
  organ,
  jumpDue: organ !== null && outlines === null ? (true as const) : undefined,
});

/** The middle slice of the first direction, with the twin's organ picked if the scan has it. */
export const startPlace = (
  manifest: Pick<ScanManifest, "organs" | "planes">,
  twinOrgan: string | null,
): ScanPlace => ({
  ...picked(scanOrganFor(manifest.organs, twinOrgan)?.key ?? null, null),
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
): ScanPlace => ({
  ...place,
  slices: { ...place.slices, [plane]: slice },
  jumpDue: undefined,
});

/** The place after an organ is picked, by the rule of `pickOrgan`. */
export const afterPick = (
  place: ScanPlace,
  key: string,
  outlines: ScanOutlines | null,
): ScanPlace => {
  const { selected, slice } = pickOrgan(place.organ, key, outlines, place.plane);
  const next = { ...place, ...picked(selected, outlines) };
  return slice === null ? next : atSlice(next, slice);
};

/**
 * The place once the outlines are read: the organ picked by then is shown where it is
 * largest, as a pick is once they are there, unless the reader went to a slice meanwhile.
 * It need not be the organ the scan opened for.
 */
export const withOutlines = (place: ScanPlace, outlines: ScanOutlines): ScanPlace => {
  if (place.organ === null || !place.jumpDue) return place;
  const best = biggestSlice(outlines, place.plane, place.organ);
  return best === null ? { ...place, jumpDue: undefined } : atSlice(place, best);
};

/**
 * The body's organ for one of the scan's, or null where the body has none (the spleen).
 * Both kidneys are "kidney" there.
 */
export const bodyOrganOf = (
  organs: readonly ScanOrgan[],
  key: string | null,
): TwinFocusOrgan | null => {
  const twin = organs.find((organ) => organ.key === key)?.twin_organ;
  return TWIN_FOCUS_ORGANS.find((organ) => organ === twin) ?? null;
};

/**
 * The place when the reader comes back from the body with `twinOrgan` picked there. The same
 * organ as before changes nothing, so the left kidney stays the left one, and the spleen
 * stays picked though the body cannot show it. Another one is picked and shown where it is
 * largest; one this scan does not have picks nothing.
 */
export const fromBody = (
  place: ScanPlace,
  organs: readonly ScanOrgan[],
  twinOrgan: TwinFocusOrgan | null,
  outlines: ScanOutlines | null,
): ScanPlace => {
  if (bodyOrganOf(organs, place.organ) === twinOrgan) return place;
  const key = scanOrganFor(organs, twinOrgan)?.key ?? null;
  return key === null
    ? { ...place, ...picked(null, outlines) }
    : afterPick({ ...place, organ: null }, key, outlines);
};

/** Whether the scan holds any of this organ. */
export const scanHas = (organs: readonly ScanOrgan[], twinOrgan: TwinFocusOrgan) =>
  organs.some((organ) => organ.twin_organ === twinOrgan && !isAbsent(organ));

/**
 * Which scan to open for the organ picked on the body: the one open already if it holds the
 * organ, else the first that does, else the one open already or the first.
 */
export const scanForOrgan = <S extends Pick<ScanManifest, "id" | "organs">>(
  scans: readonly S[],
  twinOrgan: TwinFocusOrgan | null,
  current: string | null,
): S | null => {
  const open = scans.find((scan) => scan.id === current) ?? scans[0] ?? null;
  if (open === null || twinOrgan === null || scanHas(open.organs, twinOrgan)) return open;
  return scans.find((scan) => scanHas(scan.organs, twinOrgan)) ?? open;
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
