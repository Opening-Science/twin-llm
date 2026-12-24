import { Box3, Matrix4, type Object3D, Vector3 } from "three";

import {
  explodeOffset,
  type ExplodeVector,
  twoLevelVectors,
  type Vec3,
} from "@/packages/anatomy/explode";

import { type AtlasPart } from "./prepare-atlas";

/**
 * Taking the twin apart (#935), in the viewer: Your Twin and Your Day.
 *
 * - Whole: the body as it is.
 * - Apart: every body system moves out from the body's centre as one block,
 *   the bones included (`twoLevelVectors`, `packages/anatomy/explode.ts`).
 * - One organ: with the body apart, a picked organ's system also spreads its
 *   own organs apart, the organ comes forward, and everything else fades, so
 *   it can be turned and looked at on its own. Its card (name and readings)
 *   is the pick card the viewer already shows.
 *
 * An organ is an HRA organ group (`liver`), or on BodyParts3D, which has no
 * groups, a body system. Pure apart from moving the meshes.
 */

export type ExplodeStep = "whole" | "apart";

export type ExplodeRequest = Readonly<{
  step: ExplodeStep;
  /**
   * The organ picked while apart, as its keys (`organKeyOf`); empty for none.
   * The brain is two HRA groups, so an organ can be more than one key.
   */
  organ: readonly string[];
  reducedMotion: boolean;
}>;

/** How far each stage has got, each 0 to 1. */
export type ExplodeProgress = Readonly<{ apart: number; organ: number }>;

export const WHOLE: ExplodeProgress = { apart: 0, organ: 0 };

/** Seconds a stage takes to come apart or go back. */
export const EXPLODE_SECONDS = 0.9;
/** How far a picked organ comes forward, towards the viewer (m, atlas frame). */
export const LIFT_M = 0.18;
/** What the rest fades to while one organ is out. */
export const FADED_OPACITY = 0.15;

type Part = Pick<AtlasPart, "mesh" | "system" | "group">;

/** The organ a part belongs to: its HRA group, else its system. */
export const organKeyOf = (part: Readonly<{ group: string | null; system: string }>) =>
  part.group ?? part.system;

/** Where each stage should end up for a request. */
export const explodeTarget = (request: ExplodeRequest | null): ExplodeProgress =>
  !request || request.step === "whole"
    ? WHOLE
    : { apart: 1, organ: request.organ.length === 0 ? 0 : 1 };

const smooth = (t: number) => t * t * (3 - 2 * t);

/** One frame towards the target: a steady pace, or straight there with reduced motion. */
export const stepExplode = (
  current: ExplodeProgress,
  target: ExplodeProgress,
  delta: number,
  reducedMotion: boolean,
): ExplodeProgress => {
  if (reducedMotion) return target;
  const pace = Math.max(0, delta) / EXPLODE_SECONDS;
  const toward = (from: number, to: number) =>
    from < to ? Math.min(to, from + pace) : Math.max(to, from - pace);
  return {
    apart: toward(current.apart, target.apart),
    organ: toward(current.organ, target.organ),
  };
};

export type ExplodePlan = Readonly<{
  parts: readonly Part[];
  /** Per part: its system's vector, and its organ's vector inside that system. */
  bySystem: readonly ExplodeVector[];
  byOrgan: readonly ExplodeVector[];
  /** Per part, `organKeyOf`. */
  organs: readonly string[];
  /** Per part, where its mesh sat before anything moved, in its parent's frame. */
  base: readonly Vector3[];
  /** Per part, the matrix that turns a move in the root's frame into one in its parent's. */
  toParent: readonly Matrix4[];
}>;

/**
 * The vectors for every part, from the centres of their meshes in `root`'s
 * frame. An organ's meshes move together, from the centre of their extent.
 */
export const explodePlan = (root: Object3D, parts: readonly Part[]): ExplodePlan => {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const organs = parts.map(organKeyOf);
  const boxes = new Map<string, Box3>();
  const systemOf = new Map<string, string>();
  parts.forEach((part, index) => {
    const key = organs[index]!;
    const box = new Box3().setFromObject(part.mesh).applyMatrix4(toRoot);
    const known = boxes.get(key);
    if (known) known.union(box);
    else boxes.set(key, box);
    if (!systemOf.has(key)) systemOf.set(key, part.system);
  });
  const keys = [...boxes.keys()];
  const centre = new Vector3();
  const vectors = twoLevelVectors(
    keys.map((key) => {
      boxes.get(key)!.getCenter(centre);
      return {
        centre: [centre.x, centre.y, centre.z] as Vec3,
        system: systemOf.get(key)!,
      };
    }),
  );
  const index = new Map(keys.map((key, i) => [key, i]));
  return {
    parts,
    bySystem: organs.map((key) => vectors.bySystem[index.get(key)!]!),
    byOrgan: organs.map((key) => vectors.byOrgan[index.get(key)!]!),
    organs,
    base: parts.map((part) => part.mesh.position.clone()),
    toParent: parts.map((part) => {
      const parent = part.mesh.parent;
      if (!parent) return new Matrix4();
      // Parent's frame → root's frame; only directions move, so no translation.
      const toRootFrame = new Matrix4().multiplyMatrices(toRoot, parent.matrixWorld);
      return toRootFrame.setPosition(0, 0, 0).invert();
    }),
  };
};

const systemsCache = new WeakMap<ExplodePlan, { key: string; systems: Set<string> }>();

/** The systems that hold the picked organ, remembered per plan and pick. */
const pickedSystems = (plan: ExplodePlan, organ: readonly string[]): Set<string> => {
  const key = organ.join("|");
  const known = systemsCache.get(plan);
  if (known?.key === key) return known.systems;
  const systems = new Set<string>();
  plan.parts.forEach((part, index) => {
    if (organ.includes(plan.organs[index]!)) systems.add(part.system);
  });
  systemsCache.set(plan, { key, systems });
  return systems;
};

/** A part's move in the root's frame at this progress, for the picked `organ` keys (or none). */
export const partOffset = (
  plan: ExplodePlan,
  index: number,
  progress: ExplodeProgress,
  organ: readonly string[],
): Vec3 => {
  const apart = explodeOffset(plan.bySystem[index]!, smooth(progress.apart));
  const picked = organ.includes(plan.organs[index]!);
  const sameSystem = pickedSystems(plan, organ).has(plan.parts[index]!.system);
  const organT = sameSystem ? smooth(progress.organ) : 0;
  const within = explodeOffset(plan.byOrgan[index]!, organT);
  const lift = picked ? LIFT_M * smooth(progress.organ) : 0;
  return [apart[0] + within[0], apart[1] + within[1], apart[2] + within[2] + lift];
};

/** How much of its own opacity a part keeps: the picked organ all, the rest fade. */
export const partFade = (
  plan: ExplodePlan,
  index: number,
  progress: ExplodeProgress,
  organ: readonly string[],
): number =>
  organ.length === 0 || organ.includes(plan.organs[index]!)
    ? 1
    : 1 - (1 - FADED_OPACITY) * smooth(progress.organ);

/** Moves every mesh to its place at this progress; at Whole, exactly back where it was. */
export const applyExplode = (
  plan: ExplodePlan,
  progress: ExplodeProgress,
  organ: readonly string[],
): void => {
  const move = new Vector3();
  plan.parts.forEach((part, index) => {
    const [x, y, z] = partOffset(plan, index, progress, organ);
    move.set(x, y, z).applyMatrix4(plan.toParent[index]!);
    part.mesh.position.copy(plan.base[index]!).add(move);
  });
};

/** Puts every mesh back where it was. */
export const restoreExplode = (plan: ExplodePlan): void => {
  plan.parts.forEach((part, index) => part.mesh.position.copy(plan.base[index]!));
};
