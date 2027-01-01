import { type Highlight } from "@/packages/anatomy/highlight";
import { ORGANS_STOP } from "@/packages/anatomy/layers";
import { ATLASES, type AtlasId, type AtlasScheme } from "@/packages/anatomy/manifest";
import {
  focusHighlights,
  focusOfPick,
  twinFocus,
  TWIN_FOCUS_ORGANS,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";
import { createContext, useContext } from "react";

import { type AnatomyAction, type AnatomyState } from "./anatomy/anatomy-state";
import { highlightValue } from "./anatomy/highlight-options";
import { pickedLabel } from "./environment/environment-copy";
import { type TwinLink, twinLinkHref } from "./twin-link";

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

/** What the 3D body hands over as Slices opens. */
export type SlicesAsk = Readonly<{
  /** The organ picked on the body. */
  organ: TwinFocusOrgan | null;
  /** Whether the body has organs to go back to: an atlas is installed. */
  organsHere: boolean;
}>;

export type BodySlices = SlicesAsk &
  Readonly<{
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
 * What an organ picked in Slices lights on each atlas. BodyParts3D has no kidneys in the
 * system HRA files them under, so there they light nothing rather than other organs; the
 * pick is kept, for Slices and for an atlas that has them.
 */
export const sliceHighlights = (
  organ: TwinFocusOrgan,
): Readonly<Record<AtlasScheme, Highlight | null>> => {
  const highlights = focusHighlights(organ);
  return organ === "kidney" ? { ...highlights, bodyparts3d: null } : highlights;
};

/** Whether an address asks for its organ anew, which closes Slices: not when it is read again. */
export const linkIsNew = (link: TwinLink | null, read: string | null): boolean =>
  link !== null && twinLinkHref(link) !== read;

/**
 * The atlas to turn to so that one organ can be lit, or null to stay. BodyParts3D lights
 * whole systems only, so a liver picked in Slices would light the pancreas with it there.
 * An atlas the reader chose by hand stays.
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

/** Starts the id of a highlight a pick set; a body or empty pick clears only these. */
export const PICK_PREFIX = "pick:";

/**
 * What changes on the body as Slices closes: the organ picked there is lit, unless it was
 * already, then the view asked for, then the atlas that can light it. The atlas turns on
 * Body too, as Organs is one press away; one nobody opened yet is not loaded for it.
 */
export const backFromSlices = (
  state: Pick<AnatomyState, "atlasId" | "atlasChosen" | "installed">,
  bodyOrgan: TwinFocusOrgan | null,
  { view, organ }: Pick<BodyViewRequest, "view" | "organ">,
  organAtlas: AtlasId,
): readonly AnatomyAction[] => {
  const actions: AnatomyAction[] = [];
  if (organ === null && bodyOrgan !== null) {
    actions.push({ type: "highlight", highlight: null });
  }
  if (organ !== null && organ !== bodyOrgan) {
    const highlights = sliceHighlights(organ);
    actions.push({
      type: "highlight",
      highlight: highlights[ATLASES[state.atlasId].scheme],
      from: {
        // A pick like any other: a tap beside the organs lets it go.
        id: `${PICK_PREFIX}${highlightValue(highlights.hra)}`,
        label: pickedLabel(twinFocus(organ).label),
        highlights,
      },
    });
  }
  actions.push({ type: "depth", depth: view === "organs" ? ORGANS_STOP : 0 });
  const atlasId = atlasForOrgan(state, organ, organAtlas);
  // The organ's choice, not the reader's; the pick moves over with the atlas.
  if (atlasId !== null) actions.push({ type: "atlas", atlasId, chosen: false });
  return actions;
};
