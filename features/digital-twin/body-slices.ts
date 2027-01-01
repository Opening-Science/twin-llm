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
import { type ApartBorrow } from "./anatomy/take-apart-store";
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
 * What an organ picked in Slices lights on each atlas: that organ, or nothing. BodyParts3D
 * is one mesh per system, which would light other organs under this one's name, and its
 * kidneys are not even in the system HRA files them under. The pick is kept, for Slices
 * and for an atlas with single organs.
 */
export const sliceHighlights = (
  organ: TwinFocusOrgan,
): Readonly<Record<AtlasScheme, Highlight | null>> => ({
  hra: focusHighlights(organ).hra,
  bodyparts3d: null,
});

/** Which of Body and Slices the page shows, and what each hands the other. */
export type SlicesState = Readonly<{
  open: boolean;
  opening: SlicesAsk & Pick<BodySlices, "at">;
  viewRequest: BodyViewRequest | undefined;
  /** The address with an organ read last. */
  linkRead: string | null;
}>;

export type SlicesAction =
  | Readonly<{ type: "open"; ask: SlicesAsk }>
  | Readonly<{
      type: "leave";
      view: BodyViewRequest["view"];
      organ: TwinFocusOrgan | null;
    }>
  | Readonly<{ type: "link"; link: TwinLink | null }>;

export const initialSlices: SlicesState = {
  open: false,
  opening: { organ: null, organsHere: true, at: 0 },
  viewRequest: undefined,
  linkRead: null,
};

export const slicesReducer = (state: SlicesState, action: SlicesAction): SlicesState => {
  switch (action.type) {
    case "open":
      return {
        ...state,
        open: true,
        opening: { ...action.ask, at: state.opening.at + 1 },
      };
    case "leave": {
      const { view, organ } = action;
      const at = (state.viewRequest?.at ?? 0) + 1;
      return { ...state, open: false, viewRequest: { view, organ, at } };
    }
    case "link": {
      // An address that names an organ means the 3D body, once: a refresh of the page or
      // the way back from Twin Replay reads it again and leaves Slices open.
      const href = action.link === null ? state.linkRead : twinLinkHref(action.link);
      return href === state.linkRead ? state : { ...state, open: false, linkRead: href };
    }
  }
};

/** Which of the two is on screen: neither behind Your Day, and no Slices without scans. */
export const shownNow = (
  state: Pick<SlicesState, "open">,
  page: Readonly<{ twinVisible: boolean; hasSlices: boolean }>,
): Readonly<{ body: boolean; slices: boolean }> => {
  const slices = page.twinVisible && page.hasSlices && state.open;
  return { body: page.twinVisible && !slices, slices };
};

/**
 * The atlas to turn to so that one organ can be lit, or null to stay. BodyParts3D has
 * whole systems only, so an organ picked in Slices would light nothing there. An atlas
 * the reader chose by hand stays.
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
/** A pick like any other, made in Slices: a tap beside the organs lets it go too. */
const SLICES_PICK = `${PICK_PREFIX}slices:`;

/**
 * What changes on the body as Slices closes: the organ picked there is lit, unless it was
 * already, then the view asked for, then the atlas that can light it. The atlas turns on
 * Body too, as Organs is one press away. It loads there only if Organs was open before;
 * else it waits for that press.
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
        id: `${SLICES_PICK}${highlightValue(highlights.hra)}`,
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

/**
 * The atlas to turn to for an organ picked in Slices that is not lit yet: which atlases are
 * installed may be known only after the way back, and another body starts on its own atlas.
 */
export const atlasStillDue = (
  state: Pick<
    AnatomyState,
    "atlasId" | "atlasChosen" | "installed" | "highlight" | "highlightFrom"
  >,
  organAtlas: AtlasId,
): AtlasId | null =>
  state.highlight === null && state.highlightFrom?.id.startsWith(SLICES_PICK) === true
    ? atlasForOrgan(state, litOrgan(state.highlightFrom.highlights.hra), organAtlas)
    : null;

/**
 * What the take-apart slider still has to give back after Slices. An organ picked there
 * keeps the atlas the slider only borrowed, so at 0 it does not go and take the light with
 * it. An atlas the reader had chosen by hand does come back.
 */
export const borrowAfterSlices = (
  borrowed: ApartBorrow | null,
  organ: TwinFocusOrgan | null,
): ApartBorrow | null =>
  organ !== null && borrowed !== null && !borrowed.chosen ? null : borrowed;
