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
import { type SkeletonAtlas } from "@/packages/anatomy/open-skeleton";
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

/** Where the open-anatomy CT skeleton's load stands; idle when none is on. */
export type SkeletonLoad =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{
      kind: "ready";
      anchor: "hips" | "bbox" | "atlas";
      fitOk: boolean;
      /** Bones drawn, after the ones atlas.json leaves out. */
      bones: number;
      /** How many of them open-anatomy built rather than segmented. */
      modelled: number;
      /** The placed bones' box in world space, for the camera; null when not placed. */
      box: Readonly<{ min: readonly number[]; max: readonly number[] }> | null;
    }>
  | Readonly<{ kind: "error" }>;

/** The depth of the Skeleton stop. */
export const SKELETON_STOP = 2;

/**
 * How the Body twin draws its layers. Your Twin shows two views (#985),
 * Body and Organs, swept; a configured CT skeleton brings back the four
 * layers, the full slider and the Skeleton controls, so the bones can be
 * shown, spread and picked by name.
 */
export const twinLayers = (
  skeleton: SkeletonAtlas | null,
  layers: AnatomyState["layers"],
): Readonly<{ fourLayers: boolean; layers: AnatomyState["layers"]; sweep: boolean }> =>
  skeleton === null
    ? {
        fourLayers: false,
        layers: { ...layers, muscle: false, skeleton: false },
        sweep: true,
      }
    : { fourLayers: true, layers, sweep: false };

/**
 * Whether the CT skeleton is what the view is about: it is on, placed, and the
 * Skeleton stop or "Only the skeleton" is chosen. The camera frames it then,
 * and the panel speaks only of it.
 */
export const skeletonInView = (
  state: Pick<AnatomyState, "ctSkeleton" | "isolate" | "targetDepth">,
  skeleton: unknown,
  load: SkeletonLoad,
): boolean =>
  skeleton !== null &&
  state.ctSkeleton &&
  load.kind === "ready" &&
  load.fitOk &&
  (state.isolate === "skeleton" || Math.abs(state.targetDepth - SKELETON_STOP) < 0.02);

export type AnatomyState = Readonly<{
  /** Latches true the first time anyone slides past the scan or opens a layer. */
  requested: boolean;
  targetDepth: number;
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
  /** One layer shown alone and solid, the scan and the rest hidden; null shows all. */
  isolate: AtlasLayerId | null;
  /** How far the CT skeleton's bones are spread apart, 0 (as built) to 1. */
  explode: number;
  /** The Skeleton layer draws the open-anatomy CT skeleton when one is configured. */
  ctSkeleton: boolean;
  hiddenSystems: readonly OrganSystem[];
  /** What glows, if anything. Group keys are atlas-specific, so an atlas switch clears it. */
  highlight: Highlight | null;
  /** The Biomarkers-tab row behind the highlight, if one set it (it may light nothing). */
  highlightFrom: HighlightFrom | null;
  load: AnatomyLoad;
  /** Bumped by "Try again" so the loader effect runs once more. */
  retry: number;
  /** Bumped by the CT skeleton's own "Try again", so only its loader runs again. */
  skeletonRetry: number;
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
  | Readonly<{ type: "atlas"; atlasId: AtlasId }>
  | Readonly<{ type: "installed"; installed: Readonly<Record<AtlasId, boolean>> | null }>
  | Readonly<{ type: "bodySex"; sex: BodySex | null }>
  | Readonly<{ type: "fitAtlas"; on: boolean }>
  | Readonly<{ type: "toggleLayer"; layer: AtlasLayerId }>
  | Readonly<{ type: "isolate"; layer: AtlasLayerId | null }>
  | Readonly<{ type: "explode"; amount: number }>
  | Readonly<{ type: "ctSkeleton"; on: boolean }>
  | Readonly<{ type: "toggleSystem"; system: OrganSystem }>
  | Readonly<{ type: "highlight"; highlight: Highlight | null; from?: HighlightFrom }>
  | Readonly<{ type: "load"; load: AnatomyLoad }>
  | Readonly<{ type: "retry" }>
  | Readonly<{ type: "retrySkeleton" }>;

export const initialAnatomyState: AnatomyState = {
  requested: false,
  targetDepth: DEPTH_MIN,
  atlasId: DEFAULT_ATLAS_ID,
  installed: null,
  bodySex: null,
  atlasChosen: false,
  fitAtlas: false,
  layers: { muscle: true, skeleton: true, organs: true },
  isolate: null,
  explode: 0,
  ctSkeleton: true,
  hiddenSystems: [],
  highlight: null,
  highlightFrom: null,
  load: { kind: "idle" },
  retry: 0,
  skeletonRetry: 0,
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
    highlight: from ? from.highlights[ATLASES[atlasId].scheme] : null,
    load: { kind: "idle" },
  };
};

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
        : { ...switchAtlas(state, action.atlasId), atlasChosen: true };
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
    case "isolate":
      // Isolating a layer loads the anatomy and turns that layer's toggle on,
      // so the one layer left is never a hidden one.
      return action.layer === null
        ? { ...state, isolate: null }
        : {
            ...state,
            isolate: action.layer,
            requested: true,
            layers: { ...state.layers, [action.layer]: true },
          };
    case "explode":
      return {
        ...state,
        explode: Number.isFinite(action.amount)
          ? Math.min(1, Math.max(0, action.amount))
          : 0,
      };
    case "ctSkeleton":
      return { ...state, ctSkeleton: action.on };
    case "toggleSystem":
      return {
        ...state,
        hiddenSystems: state.hiddenSystems.includes(action.system)
          ? state.hiddenSystems.filter((system) => system !== action.system)
          : [...state.hiddenSystems, action.system],
      };
    case "highlight":
      return {
        ...state,
        highlight: action.highlight,
        highlightFrom: action.from ?? null,
      };
    case "load":
      return { ...state, load: action.load };
    case "retry":
      return { ...state, load: { kind: "idle" }, retry: state.retry + 1 };
    case "retrySkeleton":
      return { ...state, skeletonRetry: state.skeletonRetry + 1 };
  }
};
