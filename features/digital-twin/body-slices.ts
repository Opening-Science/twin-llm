import { type Highlight } from "@/packages/anatomy/highlight";
import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";
import {
  focusOfPick,
  TWIN_FOCUS_ORGANS,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";
import { createContext, useContext } from "react";

import { type AnatomyState } from "./anatomy/anatomy-state";

/**
 * Body and Slices share one picked organ. The page's frame holds which of the two shows;
 * the route puts the scans in, as the scan viewer is a feature of its own.
 */

/** Asked of the 3D body as Slices closes: which view, and the organ picked there. */
export type BodyViewRequest = Readonly<{
  view: "scan" | "organs";
  organ: TwinFocusOrgan | null;
  /** Each request is applied once. */
  at: number;
}>;

export type BodySlices = Readonly<{
  /** The organ picked on the body as Slices opened. */
  organ: TwinFocusOrgan | null;
  /** Which opening this is; 0 until Slices was opened. */
  at: number;
  shown: boolean;
  /** Back to the 3D body, with the organ to light there. */
  leave: (view: BodyViewRequest["view"], organ: TwinFocusOrgan | null) => void;
}>;

export const BodySlicesContext = createContext<BodySlices | null>(null);
export const useBodySlices = (): BodySlices | null => useContext(BodySlicesContext);

/** The one organ lit on the body, or null for none, a whole system or a part Slices has no name for. */
export const litOrgan = (highlight: Highlight | null): TwinFocusOrgan | null => {
  if (highlight?.kind !== "groups") return null;
  const focus = focusOfPick(highlight.ids[0] ?? null, null);
  return TWIN_FOCUS_ORGANS.find((organ) => organ === focus) ?? null;
};

/**
 * The atlas to turn to so that one organ can be lit, or null to stay. BodyParts3D lights
 * whole systems only, so a liver picked in Slices would light all of digestion there. An
 * atlas the reader chose by hand stays.
 */
export const atlasForOrgan = (
  state: Pick<AnatomyState, "atlasId" | "atlasChosen" | "installed">,
  organ: TwinFocusOrgan | null,
  organAtlas: AtlasId,
): AtlasId | null =>
  organ !== null &&
  ATLASES[state.atlasId].scheme !== "hra" &&
  !state.atlasChosen &&
  state.installed?.[organAtlas] === true
    ? organAtlas
    : null;
