import { type AtlasAnchor } from "@/packages/anatomy/fit";
import {
  DEPTH_MAX,
  DEPTH_MIN,
  snapDepth,
  stepStop,
  type AtlasLayerId,
} from "@/packages/anatomy/layers";
import {
  type AtlasGroup,
  type Highlight,
  type PartView,
} from "@/packages/anatomy/highlight";
import {
  ATLASES,
  DEFAULT_ATLAS_ID,
  type AtlasId,
  type AtlasScheme,
} from "@/packages/anatomy/manifest";
import { type OrganSystem, type SystemId } from "@/packages/anatomy/systems";

import { atlasForBody, preferredAtlas, type BodySex } from "./atlas-sex";

/** Where the atlas load stands, as reported by the 3D layer component. */
export type AnatomyLoad =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading"; percent: number | null }>
  | Readonly<{
      kind: "ready";
      presentLayers: readonly AtlasLayerId[];
      systems: readonly OrganSystem[];
      /** Systems with a mesh in any layer, for the highlight picker. */
      partSystems: readonly SystemId[];
      /** HRA organ groups with meshes; empty on BodyParts3D. */
      groups: readonly AtlasGroup[];
      /** The parts without meshes, so the controls can tell a lit part is toggled off. */
      parts: readonly PartView[];
      anchor: AtlasAnchor;
      fitOk: boolean;
    }>
  | Readonly<{ kind: "error" }>;

export type AnatomyState = Readonly<{
  /** Latches true the first time anyone slides past the scan or opens a layer. */
  requested: boolean;
  targetDepth: number;
  /** Whether the frames draw any of the atlas; the sweep back to Body outlasts the press. */
  atlasDrawn: boolean;
  atlasId: AtlasId;
  /** Which atlases are on this machine; null until the status answers. */
  installed: Readonly<Record<AtlasId, boolean>> | null;
  /** The body's sex when it is known (a Demo body); the atlas follows it. */
  bodySex: BodySex | null;
  /** The person picked an atlas for this body; it stays until the body changes. */
  atlasChosen: boolean;
  /**
   * "Fit atlas to body": show the atlas refitted to the demo body in Blender
   * where one is made here (`fitted-option.ts` decides). Off by default.
   */
  fitAtlas: boolean;
  layers: Readonly<Record<AtlasLayerId, boolean>>;
  hiddenSystems: readonly OrganSystem[];
  /** Organ groups the viewer hid on their own (`atlas-look.ts`); atlas-specific keys. */
  hiddenGroups: readonly string[];
  /** What glows, if anything. Group keys are atlas-specific, so an atlas switch clears it. */
  highlight: Highlight | null;
  /** The Biomarkers-tab row behind the highlight, if one set it (it may light nothing). */
  highlightFrom: HighlightFrom | null;
  load: AnatomyLoad;
  /** Bumped by "Try again" so the loader effect runs once more. */
  retry: number;
}>;

/** A Biomarkers-tab row, with what it lights on each atlas kind. */
export type HighlightFrom = Readonly<{
  id: string;
  label: string;
  highlights: Readonly<Record<AtlasScheme, Highlight | null>>;
}>;

export type AnatomyAction =
  | Readonly<{ type: "depth"; depth: number }>
  | Readonly<{ type: "release" }>
  | Readonly<{ type: "step"; direction: 1 | -1 }>
  | Readonly<{
      type: "atlas";
      atlasId: AtlasId;
      /** Whether the atlas counts as chosen (default yes); the take-apart slider borrows HRA without choosing it. */
      chosen?: boolean;
    }>
  | Readonly<{ type: "installed"; installed: Readonly<Record<AtlasId, boolean>> | null }>
  | Readonly<{ type: "bodySex"; sex: BodySex | null }>
  | Readonly<{ type: "fitAtlas"; on: boolean }>
  | Readonly<{ type: "toggleLayer"; layer: AtlasLayerId }>
  | Readonly<{ type: "toggleSystem"; system: OrganSystem }>
  | Readonly<{ type: "toggleGroup"; group: string }>
  | Readonly<{ type: "highlight"; highlight: Highlight | null; from?: HighlightFrom }>
  | Readonly<{ type: "load"; load: AnatomyLoad }>
  | Readonly<{ type: "drawn"; atlas: boolean }>
  | Readonly<{ type: "retry" }>;

export const initialAnatomyState: AnatomyState = {
  requested: false,
  targetDepth: DEPTH_MIN,
  atlasDrawn: false,
  atlasId: DEFAULT_ATLAS_ID,
  installed: null,
  bodySex: null,
  atlasChosen: false,
  fitAtlas: false,
  layers: { muscle: true, skeleton: true, organs: true },
  hiddenSystems: [],
  hiddenGroups: [],
  highlight: null,
  highlightFrom: null,
  load: { kind: "idle" },
  retry: 0,
};

export { preferredAtlas } from "./atlas-sex";

/**
 * A picked highlight names one atlas's group keys, so it is cleared. A row's
 * highlight is lit again on the new atlas, so the row stays selected.
 */
const switchAtlas = (state: AnatomyState, atlasId: AtlasId): AnatomyState => {
  if (atlasId === state.atlasId) return state;
  const from = state.highlightFrom;
  return {
    ...state,
    atlasId,
    hiddenSystems: [],
    hiddenGroups: [],
    highlight: from ? from.highlights[ATLASES[atlasId].scheme] : null,
    load: { kind: "idle" },
  };
};

/**
 * Whether the Organs view is the one on screen: the view's Organs chip is
 * pressed from this depth, unless the CT reference is shown instead.
 */
export const organsViewOn = (targetDepth: number, ctShown: boolean): boolean =>
  !ctShown && targetDepth >= 1.5;

/**
 * Whether the organ atlas is on screen, or loading to be: its notes and credit
 * show exactly then, until the sweep back to Body has drawn the last of it.
 * `requested` alone stays true once the organs were opened, and the CT
 * reference is shown instead of the atlas.
 */
export const atlasShown = (
  state: Pick<AnatomyState, "requested" | "targetDepth" | "atlasDrawn">,
  ctShown: boolean,
): boolean =>
  !ctShown && state.requested && (state.targetDepth > DEPTH_MIN || state.atlasDrawn);

const withDepth = (state: AnatomyState, depth: number): AnatomyState => {
  const targetDepth = Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, depth));
  return { ...state, targetDepth, requested: state.requested || targetDepth > DEPTH_MIN };
};

export const anatomyReducer = (
  state: AnatomyState,
  action: AnatomyAction,
): AnatomyState => {
  switch (action.type) {
    case "depth":
      return withDepth(state, action.depth);
    case "release":
      return withDepth(state, snapDepth(state.targetDepth));
    case "step":
      return withDepth(state, stepStop(state.targetDepth, action.direction));
    case "atlas":
      return action.atlasId === state.atlasId
        ? state
        : { ...switchAtlas(state, action.atlasId), atlasChosen: action.chosen ?? true };
    case "installed": {
      // A choice made before the status arrived is kept unless it is missing;
      // otherwise the atlas follows the body's sex.
      const known =
        action.installed === state.installed
          ? state
          : { ...state, installed: action.installed };
      return switchAtlas(
        known,
        state.atlasChosen
          ? preferredAtlas(state.atlasId, action.installed)
          : atlasForBody(state.bodySex, state.atlasId, action.installed),
      );
    }
    case "bodySex":
      // Another body starts from its own sex again, whatever was chosen before.
      if (action.sex === state.bodySex) return state;
      return switchAtlas(
        { ...state, bodySex: action.sex, atlasChosen: false },
        atlasForBody(action.sex, state.atlasId, state.installed),
      );
    case "fitAtlas":
      // The same atlas, placed another way: highlight, layers and depth stay.
      return action.on === state.fitAtlas ? state : { ...state, fitAtlas: action.on };
    case "toggleLayer":
      // A toggle only hides or shows; the atlas loads when someone moves past the scan.
      return {
        ...state,
        layers: { ...state.layers, [action.layer]: !state.layers[action.layer] },
      };
    case "toggleSystem":
      return {
        ...state,
        hiddenSystems: state.hiddenSystems.includes(action.system)
          ? state.hiddenSystems.filter((system) => system !== action.system)
          : [...state.hiddenSystems, action.system],
      };
    case "toggleGroup":
      return {
        ...state,
        hiddenGroups: state.hiddenGroups.includes(action.group)
          ? state.hiddenGroups.filter((group) => group !== action.group)
          : [...state.hiddenGroups, action.group],
      };
    case "highlight":
      return {
        ...state,
        highlight: action.highlight,
        highlightFrom: action.from ?? null,
      };
    case "load":
      return { ...state, load: action.load };
    case "drawn":
      return action.atlas === state.atlasDrawn
        ? state
        : { ...state, atlasDrawn: action.atlas };
    case "retry":
      return { ...state, load: { kind: "idle" }, retry: state.retry + 1 };
  }
};
