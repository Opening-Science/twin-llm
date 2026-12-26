/**
 * The scan page's View and organ picking as plain rules, so they can be tested without a
 * browser. The viewer applies them; focus moves only where these say.
 */

import { type Plane, polygonArea, type ScanOutlines } from "./manifest";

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
