import { Box3, Matrix4, type Object3D, Vector3 } from "three";

import {
  bodyCentre,
  explodeOffset,
  type ExplodeVector,
  RING,
  ringVectors,
  type Vec3,
} from "@/packages/anatomy/explode";

import { isNerveGroup } from "@/packages/anatomy/nerves";

import { type AtlasPart } from "./prepare-atlas";

/**
 * Taking the twin apart (#935), in the viewer: Your Twin and Your Day.
 *
 * - Whole: the body as it is.
 * - Apart: the organs (bones included) move out to an even ring around the
 *   body (`ringVectors`, `packages/anatomy/explode.ts`). What runs through the
 *   whole body, the blood vessels and the nerves, stays in place as a faint
 *   frame and cannot be tapped, so a tap lands on an organ. Small parts (ducts,
 *   calyces, eye muscles) travel with the nearest organ.
 * - One organ: with the body apart, a tapped organ comes to the front of the
 *   chest and everything else fades, so it can be turned and looked at on its
 *   own. Its card (name and readings) docks at the bottom of the view.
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
/** Where a tapped organ goes: this far in front of the body's centre (m, atlas frame)... */
export const LIFT_M = 0.25;
/** ...and this share of the body's height above it, at the chest, clear of a card docked below. */
export const LIFT_UP_SHARE = 0.22;
/** What the vessels and nerves fade to while the body is apart. */
export const FRAME_OPACITY = 0.3;
/** What everything but the tapped organ fades to. */
export const FADED_OPACITY = 0.15;
/** An organ taller than this share of the body runs through it (the vessel tree): a frame, as are the nerves. */
export const FRAME_HEIGHT_SHARE = 0.45;
/** An organ whose box's diagonal is under this (m) travels with the nearest organ. */
export const SMALL_M = 0.04;

/**
 * HRA organ groups that are one organ to look at: they move as one block and
 * a tap on any of them takes out all of them. Each list starts with the group
 * that names the organ. Both donors' spellings are listed (`liverducts`,
 * `ductsliver`).
 */
export const ORGAN_CLUSTERS: readonly (readonly string[])[] = [
  ["brain", "allenbrain", "eye", "nerveseye", "muscleseye"],
  ["lung", "trachea", "mainbronchus", "larynx", "muscleslarynx"],
  [
    "liver",
    "liverducts",
    "ductsliver",
    "gallbladder",
    "gallbladderducts",
    "ductsgallbladder",
  ],
  ["pancreas", "pancreasducts", "ductspancreas"],
  ["kidney", "majorcalyx", "minorcalyx", "renalpelvis", "ureter"],
  ["largeintestine", "colon", "epiploicappendageoftransversecolon"],
  ["urinarybladder", "otherurethra", "prostate", "vasdeferens"],
  ["uterus", "fallopiantube", "ligamentsuterusovaries", "ovary", "vagina"],
  ["vertebrae", "intervertebraldisk", "spinalcord"],
  ["sternum", "manubrium"],
  ["mouth", "palatinetonsil", "hyoid"],
  ["knee", "kneeligaments", "ligamentsknee", "musclesknee"],
];

const CLUSTER_OF = new Map(
  ORGAN_CLUSTERS.flatMap((list) => list.map((key) => [key, list[0]!] as const)),
);

/** The ring stays this share of the body's height inside its top and bottom, and reaches at least `RING_MIN_M`. */
export const RING_MARGIN_SHARE = 0.15;
export const RING_MIN_M = 0.2;

type Part = Pick<AtlasPart, "mesh" | "system" | "group">;

/** The organ a part belongs to: its HRA group's cluster (`ORGAN_CLUSTERS`), else the group, else its system. */
export const organKeyOf = (part: Readonly<{ group: string | null; system: string }>) =>
  part.group === null ? part.system : (CLUSTER_OF.get(part.group) ?? part.group);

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
  /** Per part: its organ's move to the ring (none for a frame part). */
  ring: readonly ExplodeVector[];
  /** Per part: the move that brings its organ to the front of the chest. */
  front: readonly Vec3[];
  /** Per part: it belongs to the frame (vessels, nerves) that stays in place. */
  frame: readonly boolean[];
  /** Per part, `organKeyOf`. */
  organs: readonly string[];
  /** Per part, where its mesh sat before anything moved, in its parent's frame. */
  base: readonly Vector3[];
  /** Per part, the matrix that turns a move in the root's frame into one in its parent's. */
  toParent: readonly Matrix4[];
}>;

const STILL: ExplodeVector = { direction: [0, 0, 1], distance: 0 };

type Organ = { key: string; box: Box3; centre: Vec3; size: number };

/** Each organ's box in `root`'s frame, in first-seen order. */
const organBoxes = (
  root: Object3D,
  parts: readonly Part[],
  organs: readonly string[],
) => {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const boxes = new Map<string, Box3>();
  parts.forEach((part, index) => {
    const key = organs[index]!;
    const box = new Box3().setFromObject(part.mesh).applyMatrix4(toRoot);
    const known = boxes.get(key);
    if (known) known.union(box);
    else boxes.set(key, box);
  });
  return { toRoot, boxes };
};

const asVec3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];

/** The organs that run through the whole body (the vessel tree, the nerves), as keys. */
const frameKeys = (boxes: ReadonlyMap<string, Box3>): Set<string> => {
  const body = new Box3();
  for (const box of boxes.values()) body.union(box);
  const height = body.getSize(new Vector3()).y;
  const frame = new Set<string>();
  for (const [key, box] of boxes)
    if (isNerveGroup(key) || box.getSize(new Vector3()).y > FRAME_HEIGHT_SHARE * height)
      frame.add(key);
  return frame;
};

/**
 * The parts that can be tapped while the body is apart: all but the frame.
 * Without a root (no atlas drawn yet) every part.
 */
export const apartPickable = <T extends Part>(
  root: Object3D,
  parts: readonly T[],
): readonly T[] => {
  const organs = parts.map(organKeyOf);
  const frame = frameKeys(organBoxes(root, parts, organs).boxes);
  return parts.filter((_, index) => !frame.has(organs[index]!));
};

/**
 * Every part's moves, from the boxes of the organs' meshes in `root`'s frame.
 * An organ's meshes move together.
 */
export const explodePlan = (root: Object3D, parts: readonly Part[]): ExplodePlan => {
  const organs = parts.map(organKeyOf);
  const { toRoot, boxes } = organBoxes(root, parts, organs);
  const frame = frameKeys(boxes);
  const all: Organ[] = [...boxes].map(([key, box]) => ({
    key,
    box,
    centre: asVec3(box.getCenter(new Vector3())),
    size: box.getSize(new Vector3()).length(),
  }));
  const moving = all.filter((organ) => !frame.has(organ.key));
  const big = moving.filter((organ) => organ.size >= SMALL_M);
  const leaders = big.length > 0 ? big : moving;
  const whole = new Box3();
  for (const organ of all) whole.union(organ.box);
  const wholeSize = whole.getSize(new Vector3());
  // The ring goes round the organs, reaching up to the top of the head and
  // down towards the feet, so it stays inside the view the body fills.
  const centre = bodyCentre(leaders.map(({ centre }) => ({ centre, given: null })));
  const reach = (room: number) =>
    Math.max(RING_MIN_M, room - RING_MARGIN_SHARE * wholeSize.y);
  const vectors = ringVectors(
    leaders.map(({ centre, size }) => ({ centre, size })),
    {
      centre,
      up: reach(whole.max.y - centre[1]) / (1 + RING.stagger),
      down: reach(centre[1] - whole.min.y) / (1 + RING.stagger),
    },
  );
  const ringOf = new Map<string, ExplodeVector>(
    leaders.map((organ, i) => [organ.key, vectors[i]!]),
  );
  const distance2 = (a: Vec3, b: Vec3) =>
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // A small organ moves as the organ nearest to it does.
  for (const organ of moving) {
    if (ringOf.has(organ.key)) continue;
    let nearest = leaders[0]!;
    for (const leader of leaders)
      if (
        distance2(leader.centre, organ.centre) < distance2(nearest.centre, organ.centre)
      )
        nearest = leader;
    ringOf.set(organ.key, ringOf.get(nearest.key) ?? STILL);
  }
  const body = asVec3(whole.getCenter(new Vector3()));
  const spot: Vec3 = [body[0], body[1] + LIFT_UP_SHARE * wholeSize.y, body[2] + LIFT_M];
  const frontOf = new Map<string, Vec3>(
    all.map(({ key, centre }) => [
      key,
      [spot[0] - centre[0], spot[1] - centre[1], spot[2] - centre[2]],
    ]),
  );
  return {
    parts,
    ring: organs.map((key) => ringOf.get(key) ?? STILL),
    front: organs.map((key) => frontOf.get(key)!),
    frame: organs.map((key) => frame.has(key)),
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

/** The part is in the tapped organ; `organ` may name HRA groups or their clusters. */
const isOut = (plan: ExplodePlan, index: number, organ: readonly string[]) => {
  const key = plan.organs[index]!;
  return organ.some((name) => (CLUSTER_OF.get(name) ?? name) === key);
};

/** A part's move in the root's frame at this progress, for the picked `organ` keys (or none). */
export const partOffset = (
  plan: ExplodePlan,
  index: number,
  progress: ExplodeProgress,
  organ: readonly string[],
): Vec3 => {
  const ring = explodeOffset(plan.ring[index]!, smooth(progress.apart));
  if (!isOut(plan, index, organ)) return ring;
  // The tapped organ goes from its place on the ring to the front of the chest.
  const t = smooth(progress.organ);
  const front = plan.front[index]!;
  return [
    ring[0] + (front[0] - ring[0]) * t,
    ring[1] + (front[1] - ring[1]) * t,
    ring[2] + (front[2] - ring[2]) * t,
  ];
};

/** How much of its own opacity a part keeps: the frame fades while apart, all but the tapped organ while one is out. */
export const partFade = (
  plan: ExplodePlan,
  index: number,
  progress: ExplodeProgress,
  organ: readonly string[],
): number => {
  if (organ.length > 0 && isOut(plan, index, organ)) return 1;
  const apart = plan.frame[index] ? 1 - (1 - FRAME_OPACITY) * smooth(progress.apart) : 1;
  const out = organ.length > 0 ? 1 - (1 - FADED_OPACITY) * smooth(progress.organ) : 1;
  return Math.min(apart, out);
};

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
