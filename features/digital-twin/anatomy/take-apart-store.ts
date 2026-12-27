import { type Box3 } from "three";

import { type AtlasId } from "@/packages/anatomy/manifest";
import { nearestStop, type TakeApartLayer } from "@/packages/anatomy/take-apart";

import { type TakeApartSource } from "./take-apart-pieces";
import { type TakeApartSurfaceShown } from "./take-apart-scan-surface";

/**
 * What the take-apart slider and its 3D scene share (#935). The slider writes
 * `t`; the scene, which loads the pieces the first time `t` leaves 0, writes
 * back how far it got, the name under the pointer and where each layer's name
 * goes on screen. A small external store, so a drag does not re-render the
 * whole twin.
 */
export type TakeApartStatus = "idle" | "loading" | "ready" | "error";

export type ScreenPoint = Readonly<{ x: number; y: number }>;

export type TakeApartState = Readonly<{
  t: number;
  status: TakeApartStatus;
  /** Pieces to see at the last stop. */
  count: number;
  sources: readonly TakeApartSource[];
  /** The Body figure: the demo body, the open scan's surface, or none because the scan's could not be used. */
  surface: TakeApartSurfaceShown | null;
  hovered: string | null;
  /** Where each layer's name sits, in canvas pixels; null when the layers are not apart. */
  feet: Readonly<Record<TakeApartLayer, ScreenPoint>> | null;
  /** The boxes the camera frames at each stop, in world space, once loaded. */
  frames: Readonly<{ body: Box3; layers: Box3; pieces: Box3 }> | null;
  /** Counts each new set of frames (the atlas moved, or the grid was laid out again), so the camera follows. */
  framesVersion: number;
}>;

export const TAKE_APART_START: TakeApartState = {
  t: 0,
  status: "idle",
  count: 0,
  sources: [],
  surface: null,
  hovered: null,
  feet: null,
  frames: null,
  framesVersion: 0,
};

export type TakeApartStore = Readonly<{
  get: () => TakeApartState;
  set: (change: Partial<TakeApartState>) => void;
  subscribe: (listener: () => void) => () => void;
}>;

export const createTakeApartStore = (
  start: TakeApartState = TAKE_APART_START,
): TakeApartStore => {
  let state = start;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (change) => {
      const next = { ...state, ...change };
      const keys = Object.keys(change) as (keyof TakeApartState)[];
      if (keys.every((key) => next[key] === state[key])) return;
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

/**
 * Which view the camera frames: "whole" at 0, else the nearest stop, with
 * ":loading" until the pieces' boxes are known and then "#" and their version. A plain string, so a drag
 * between two stops changes nothing to re-render.
 */
export const apartViewOf = (state: TakeApartState): string => {
  if (state.t <= 0) return "whole";
  const stop = nearestStop(state.t);
  return state.frames ? `${stop}#${state.framesVersion}` : `${stop}:loading`;
};

/** The atlas held while the slider borrows HRA, to return to at 0. */
export type ApartBorrow = Readonly<{ atlasId: AtlasId; chosen: boolean }>;

/** An atlas the pieces need that is not installed; null when nothing is known to be missing. */
export type ApartMissing = "hra" | "bodyparts3d" | null;

/**
 * The pieces come from two atlases: HRA for this body, and BodyParts3D's bones
 * and vessels. Null until the status route has answered.
 */
export const takeApartMissing = (
  installed: Readonly<Record<AtlasId, boolean>> | null,
  hra: "hra-m" | "hra-f",
): ApartMissing => {
  if (installed === null) return null;
  if (!installed[hra]) return "hra";
  return installed.bodyparts3d ? null : "bodyparts3d";
};

/**
 * What the slider does to the atlas as `t` moves: on an atlas other than HRA
 * the first move borrows the HRA atlas for the body (`borrow`), and back at 0
 * the atlas it borrowed from returns (`return`). Nothing when HRA is shown,
 * or when an atlas the pieces need is not installed.
 */
export const apartAtlasStep = ({
  t,
  shown,
  chosen,
  hra,
  missing,
  borrowed,
}: Readonly<{
  t: number;
  shown: AtlasId;
  chosen: boolean;
  hra: "hra-m" | "hra-f";
  missing: boolean;
  borrowed: ApartBorrow | null;
}>):
  | Readonly<{ kind: "borrow"; atlasId: AtlasId; keep: ApartBorrow }>
  | Readonly<{ kind: "return"; atlasId: AtlasId; chosen: boolean }>
  | null => {
  const onHra = shown === "hra-m" || shown === "hra-f";
  if (t > 0 && !onHra && !missing && borrowed === null)
    return { kind: "borrow", atlasId: hra, keep: { atlasId: shown, chosen } };
  if (t <= 0 && borrowed !== null)
    return { kind: "return", atlasId: borrowed.atlasId, chosen: borrowed.chosen };
  return null;
};

/**
 * Whether the scan's markers, measurement lines and landmark names show: they
 * belong to the whole scan, so they hide while it is apart and come back at 0,
 * with the tick boxes as they were (nothing here changes them).
 */
export const scanOverlaysOn = (kind: "scan" | "demo", apart: boolean): boolean =>
  kind === "scan" && !apart;
