import { Matrix3, Mesh, type Object3D, Quaternion, Vector3 } from "three";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";

import { crotchHeight, hraAnatomy, smoothstep } from "./vessel-fit";

/**
 * Puts BodyParts3D's vessels and Z-Anatomy's nerves in the same arms and legs
 * on Your Twin's female demo body. Both layers come from the same donor but
 * are fitted to the HRA atlas apart: the nerves' arms are turned to the ANNY
 * demo body's arm pose (`fit_nerves.py`), the vessels' legs onto the HRA legs
 * (`vessel-fit.ts`). Left so, each hand and foot showed twice, 10 and 6 cm
 * apart. So each layer takes the other's limbs where the other was fitted:
 *
 * - Arms: each arm's vessels turned rigidly at the shoulder, elbow and wrist,
 *   as the nerves were, by the turns that bring its arteries closest to the
 *   arm nerves. BodyParts3D names no arm bone, so the joints are named
 *   vessels: the axillary vein, the recurrent arteries just below the elbow,
 *   and the dorsal carpal branches at the wrist.
 * - Legs: each leg's nerves turned as a whole about the thigh, by
 *   the turn that brings them closest to that leg's vessels, eased in from
 *   the bottom of the spine down to the thigh as the vessels' own leg step is.
 *
 * Nothing is redrawn or stretched: every turn is rigid, blended across its
 * joint so nothing kinks.
 */

/** Distances past this (m) count as this: a far point neither helps nor hurts a turn. */
const CAP = 0.06;
const CELL = 0.03;
const FINE = 0.004;
/** The shoulder turn blends in over this far down the arm, as the nerves' does. */
const ARM_BLEND = 0.06;
/** The elbow and wrist turns blend in over this span centred on the joint, as the nerves' do. */
const JOINT_BLEND = 0.04;
/** A vessel is part of the arm when its centre lies this close to the shoulder–elbow–wrist–hand line. */
const ARM_REACH = 0.07;
const TURN_STEPS_DEG = [16, 8, 4, 2, 1];
const TURN_MAX_DEG = 100;
const SAMPLES = 600;

/** The distance from a point to the nearest of `points`, up to `CAP`, by a grid of cells. */
export const nearestGrid = (points: readonly Vector3[], cell = CELL) => {
  const cells = new Map<number, Vector3[]>();
  const index = (value: number) => Math.floor(value / cell);
  // One number per cell; exact while the points lie within ±500 cells of the origin.
  const keyOf = (x: number, y: number, z: number) =>
    ((x + 512) * 1024 + (y + 512)) * 1024 + z + 512;
  // One point per few millimetres is enough to measure centimetres, and much faster.
  const fine = (value: number) => Math.floor(value / FINE);
  const seen = new Set<number>();
  for (const point of points) {
    const spot = keyOf(fine(point.x), fine(point.y), fine(point.z));
    if (seen.has(spot)) continue;
    seen.add(spot);
    const key = keyOf(index(point.x), index(point.y), index(point.z));
    const list = cells.get(key);
    if (list) list.push(point);
    else cells.set(key, [point]);
  }
  const reach = Math.ceil(CAP / cell);
  return (point: Vector3): number => {
    const x = index(point.x);
    const y = index(point.y);
    const z = index(point.z);
    let best = CAP * CAP;
    for (let dx = -reach; dx <= reach; dx += 1)
      for (let dy = -reach; dy <= reach; dy += 1)
        for (let dz = -reach; dz <= reach; dz += 1) {
          const list = cells.get(keyOf(x + dx, y + dy, z + dz));
          if (!list) continue;
          for (const other of list) best = Math.min(best, point.distanceToSquared(other));
        }
    return Math.sqrt(best);
  };
};

/** A turn about a pivot, as a rotation vector in degrees. */
export type Turn = Readonly<{ pivot: Vector3; degrees: Vector3 }>;

const quaternion = new Quaternion();
const axis = new Vector3();
/** Turns `point` about the pivot by `weight` of the turn, in place. */
export const applyTurn = (point: Vector3, turn: Turn, weight: number): Vector3 => {
  if (weight <= 0) return point;
  const angle = turn.degrees.length() * weight;
  point.sub(turn.pivot);
  if (angle > 0) {
    axis.copy(turn.degrees).normalize();
    point.applyQuaternion(quaternion.setFromAxisAngle(axis, (angle * Math.PI) / 180));
  }
  return point.add(turn.pivot);
};

/** Turns a direction (a normal) by `weight` of the turn, in place. */
const turnDirection = (direction: Vector3, turn: Turn, weight: number) => {
  const angle = turn.degrees.length() * weight;
  if (weight <= 0 || angle <= 0) return direction;
  axis.copy(turn.degrees).normalize();
  return direction.applyQuaternion(
    quaternion.setFromAxisAngle(axis, (angle * Math.PI) / 180),
  );
};

/**
 * Deterministic step-halving search, from no turn, for the turn about `pivot`
 * that lowers `score` most, over the rotation vector's given `components`.
 */
export const searchTurn = (
  pivot: Vector3,
  score: (turn: Turn) => number,
  components: readonly ("x" | "y" | "z")[] = ["x", "y", "z"],
): Turn => {
  let best: Turn = { pivot, degrees: new Vector3() };
  let bestScore = score(best);
  for (const degrees of TURN_STEPS_DEG) {
    let improved = true;
    while (improved) {
      improved = false;
      for (const sign of [1, -1])
        for (const component of components) {
          const trial = best.degrees.clone();
          trial[component] += sign * degrees;
          if (trial.length() > TURN_MAX_DEG) continue;
          const value = score({ pivot, degrees: trial });
          if (value >= bestScore - 1e-7) continue;
          best = { pivot, degrees: trial };
          bestScore = value;
          improved = true;
        }
    }
  }
  return best;
};

/** Every `step`th of `points`, about `SAMPLES` of them. */
const sample = <T>(items: readonly T[]): T[] => {
  const step = Math.max(1, Math.floor(items.length / SAMPLES));
  return items.filter((_, i) => i % step === 0);
};

const meanScore = (
  points: readonly Vector3[],
  weights: readonly number[],
  turn: Turn,
  near: (p: Vector3) => number,
) => {
  let total = 0;
  const moved = new Vector3();
  for (let i = 0; i < points.length; i += 1)
    total += near(applyTurn(moved.copy(points[i]!), turn, weights[i]!));
  return points.length > 0 ? total / points.length : 0;
};

/** A mesh's vertices in world space, and how to write them back. */
const worldVertices = (mesh: Mesh) => {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute("position");
  const normal = mesh.geometry.getAttribute("normal");
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
  );
  const toWorld = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const normals = normal
    ? Array.from({ length: normal.count }, (_, i) =>
        new Vector3().fromBufferAttribute(normal, i).applyMatrix3(toWorld).normalize(),
      )
    : null;
  const save = () => {
    const back = mesh.matrixWorld.clone().invert();
    const fromWorld = new Matrix3().getNormalMatrix(back);
    const local = new Vector3();
    for (let i = 0; i < points.length; i += 1) {
      local.copy(points[i]!).applyMatrix4(back);
      position.setXYZ(i, local.x, local.y, local.z);
      const n = normals?.[i];
      if (n && normal) {
        local.copy(n).applyMatrix3(fromWorld).normalize();
        normal.setXYZ(i, local.x, local.y, local.z);
      }
    }
    position.needsUpdate = true;
    if (normal) normal.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  };
  return { points, normals, save };
};

const distanceToChain = (point: Vector3, chain: readonly Vector3[]) => {
  let best = Infinity;
  const along = new Vector3();
  for (let k = 0; k + 1 < chain.length; k += 1) {
    const a = chain[k]!;
    const ab = chain[k + 1]!.clone().sub(a);
    const t = Math.min(1, Math.max(0, along.copy(point).sub(a).dot(ab) / ab.lengthSq()));
    best = Math.min(best, point.distanceTo(along.copy(a).addScaledVector(ab, t)));
  }
  return best;
};

const meanOf = (points: readonly Vector3[]): Vector3 | null =>
  points.length > 0
    ? points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
    : null;

type ArmReport = Readonly<{
  shoulder: number;
  elbow: number;
  wrist: number;
  before: number;
  after: number;
}>;
type LegReport = Readonly<{ degrees: number; before: number; after: number }>;
export type LimbMatch = Readonly<{
  arms: Readonly<Record<"left" | "right", ArmReport | null>>;
  legs: Readonly<Record<"left" | "right", LegReport | null>>;
  /**
   * Moves a point in the atlas's frame as the arm vessels around it were
   * moved, in place: what the particles riding those vessels need.
   */
  moveArms: (point: Vector3) => void;
}>;
type ArmMatch = Readonly<{ report: ArmReport; move: (point: Vector3) => void }>;

const ARM_JOINTS = {
  shoulder: (side: string) => (name: string) => name === `${side} axillary vein`,
  elbow: (side: string) => (name: string) =>
    new RegExp(`^${side} (anterior ulnar|posterior ulnar|radial) recurrent artery$`).test(
      name,
    ),
  wrist: (side: string) => (name: string) =>
    name === `dorsal carpal branch of ${side} radial artery` ||
    name === `${side} dorsal carpal branch of ulnar artery`,
};
const ARTERY = /artery|arch/;

/**
 * Turns one arm's vessels onto that arm's nerves; changes `points` and
 * `normals` in place, and returns the same motion for any point. Null when a
 * joint vessel or the arm nerves are missing.
 */
const matchArm = (
  side: 1 | -1,
  mid: number,
  vessels: ReturnType<typeof worldVertices>,
  structureOf: (vertex: number) => number,
  names: readonly string[],
  nerves: readonly Vector3[],
): ArmMatch | null => {
  const label = side > 0 ? "left" : "right";
  const { points, normals } = vessels;
  const byStructure = new Map<number, number[]>();
  for (let i = 0; i < points.length; i += 1) {
    const id = structureOf(i);
    const list = byStructure.get(id);
    if (list) list.push(i);
    else byStructure.set(id, [i]);
  }
  const jointOf = (test: (name: string) => boolean) =>
    meanOf(
      [...byStructure]
        .filter(([id]) => test(names[id] ?? ""))
        .flatMap(([, vertices]) => vertices.map((i) => points[i]!)),
    );
  const shoulder = jointOf(ARM_JOINTS.shoulder(label));
  const elbow = jointOf(ARM_JOINTS.elbow(label));
  const wrist = jointOf(ARM_JOINTS.wrist(label));
  const armNerves = nerves.filter((p) => (p.x - mid) * side > 0);
  if (!shoulder || !elbow || !wrist || armNerves.length === 0) return null;

  const hand = wrist.clone().addScaledVector(wrist.clone().sub(elbow), 0.8);
  const chain = [shoulder, elbow, wrist, hand];
  // Which points are this arm's, as its vessels were chosen: before any turn.
  const line = chain.map((joint) => joint.clone());
  const top = shoulder.y + 0.02;
  const inArm = (point: Vector3) =>
    (point.x - mid) * side > 0 &&
    point.y <= top &&
    distanceToChain(point, line) <= ARM_REACH;
  const steps: { turn: Turn; weightOf: (point: Vector3) => number }[] = [];
  const arm: number[] = [];
  const arteries: number[] = [];
  for (const [id, vertices] of byStructure) {
    const centre = meanOf(vertices.map((i) => points[i]!));
    if (!centre || (centre.x - mid) * side <= 0) continue;
    if (centre.y > shoulder.y + 0.02 || distanceToChain(centre, chain) > ARM_REACH)
      continue;
    arm.push(...vertices);
    if (ARTERY.test(names[id] ?? "")) arteries.push(...vertices);
  }
  const near = nearestGrid(armNerves);
  const scored = sample(arteries);
  const score = (indices: readonly number[]) =>
    indices.reduce((sum, i) => sum + near(points[i]!), 0) / Math.max(1, indices.length);
  const before = score(scored);

  const angles: number[] = [];
  const joints = [shoulder, elbow, wrist];
  for (let k = 0; k < 3; k += 1) {
    const pivot = joints[k]!;
    const down =
      k === 0
        ? wrist.clone().sub(shoulder).normalize()
        : pivot
            .clone()
            .sub(joints[k - 1]!)
            .normalize();
    const at = pivot.clone();
    const weightOf = (point: Vector3) => {
      const t = point.clone().sub(at).dot(down);
      return k === 0
        ? smoothstep(0, ARM_BLEND, t)
        : smoothstep(-JOINT_BLEND / 2, JOINT_BLEND / 2, t);
    };
    const moving = scored.filter((i) => weightOf(points[i]!) > 0);
    const movingPoints = moving.map((i) => points[i]!);
    const movingWeights = movingPoints.map(weightOf);
    const turn = searchTurn(pivot, (trial) =>
      meanScore(movingPoints, movingWeights, trial, near),
    );
    angles.push(turn.degrees.length());
    steps.push({ turn, weightOf });
    for (const i of arm) {
      const weight = weightOf(points[i]!);
      if (weight <= 0) continue;
      applyTurn(points[i]!, turn, weight);
      const n = normals?.[i];
      if (n) turnDirection(n, turn, weight).normalize();
    }
    // The joints further down move with the arm.
    for (const later of joints.slice(k + 1)) applyTurn(later, turn, weightOf(later));
  }
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    report: {
      shoulder: round(angles[0] ?? 0),
      elbow: round(angles[1] ?? 0),
      wrist: round(angles[2] ?? 0),
      before: round(before * 100),
      after: round(score(scored) * 100),
    },
    move: (point: Vector3) => {
      if (!inArm(point)) return;
      for (const { turn, weightOf } of steps) applyTurn(point, turn, weightOf(point));
    },
  };
};

const LEG_NERVES = new Set(["lumbarplexus", "sacralplexus"]);
const ARM_NERVES = new Set(["brachialplexus"]);

/**
 * Matches the arms of BodyParts3D's fitted vessels to the arm nerves, and the
 * nerves' legs to the vessels' legs, in `atlas`, in place. `vessels` is the
 * fitted vessel mesh, `names` its structure names by `_structure` id. Null
 * when the atlas lacks what this needs (landmarks, nerves); then nothing moves.
 */
export const matchLimbs = (
  atlas: Object3D,
  vessels: Mesh,
  names: readonly string[],
): LimbMatch | null => {
  const anatomy = hraAnatomy(atlas);
  const structure = vessels.geometry.getAttribute("_structure");
  if (!anatomy || !structure) return null;
  const { mid, skin, landmarks } = anatomy;
  const crotch = crotchHeight(skin, mid);
  if (crotch === null) return null;

  const nerveMeshes: { mesh: Mesh; group: string }[] = [];
  atlas.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const raw = groupKey(node.userData, node.name);
    const group = raw && normaliseGroup(raw);
    if (group && (LEG_NERVES.has(group) || ARM_NERVES.has(group)))
      nerveMeshes.push({ mesh: node, group });
  });
  if (nerveMeshes.length === 0) return null;

  const vesselVertices = worldVertices(vessels);
  const armNerves = nerveMeshes
    .filter(({ group }) => ARM_NERVES.has(group))
    .flatMap(({ mesh }) => worldVertices(mesh).points);
  const structureOf = (vertex: number) => structure.getX(vertex);
  const left = matchArm(1, mid, vesselVertices, structureOf, names, armNerves);
  const right = matchArm(-1, mid, vesselVertices, structureOf, names, armNerves);
  const arms = { left: left?.report ?? null, right: right?.report ?? null };
  const moveArms = (point: Vector3) => {
    left?.move(point);
    right?.move(point);
  };
  vesselVertices.save();

  const legMeshes = nerveMeshes
    .filter(({ group }) => LEG_NERVES.has(group))
    .map(({ mesh }) => worldVertices(mesh));
  const thigh = skin.floor + 0.65 * (crotch - skin.floor);
  const easeTop = landmarks.spineBottom.y;
  const legs = { left: null as LegReport | null, right: null as LegReport | null };
  for (const side of [1, -1] as const) {
    const out = (p: Vector3) => (p.x - mid) * side;
    const nerves = legMeshes.flatMap(({ points }) => points.filter((p) => out(p) > 0));
    const band = nerves.filter((p) => Math.abs(p.y - thigh) < 0.02);
    const pivot = meanOf(band);
    // Arteries only: the leg nerves run with them, not with the veins under the skin.
    const legVessels = vesselVertices.points.filter(
      (p, i) => out(p) > 0 && p.y < crotch && ARTERY.test(names[structureOf(i)] ?? ""),
    );
    if (!pivot || legVessels.length === 0 || !(easeTop > thigh)) continue;
    const weightOf = (p: Vector3) =>
      smoothstep(easeTop, thigh, p.y) * smoothstep(0.005, 0.03, out(p));
    const near = nearestGrid(legVessels);
    // Below the knee, where the tibial and fibular nerves run beside the tibial arteries;
    // in the thigh the sciatic nerve runs apart from the femoral vessels.
    const knee = skin.floor + 0.35 * (crotch - skin.floor);
    const scored = sample(nerves.filter((p) => p.y <= knee));
    const ones = scored.map(() => 1);
    // No twist about the leg's own (upright) axis: a twist would slide the nerves round
    // onto whichever artery is nearest.
    const turn = searchTurn(pivot, (trial) => meanScore(scored, ones, trial, near), [
      "x",
      "z",
    ]);
    const before = meanScore(scored, ones, { pivot, degrees: new Vector3() }, near);
    const after = meanScore(scored, ones, turn, near);
    for (const { points, normals } of legMeshes)
      for (let i = 0; i < points.length; i += 1) {
        const p = points[i]!;
        if (out(p) <= 0) continue;
        const weight = weightOf(p);
        if (weight <= 0) continue;
        applyTurn(p, turn, weight);
        const n = normals?.[i];
        if (n) turnDirection(n, turn, weight).normalize();
      }
    legs[side > 0 ? "left" : "right"] = {
      degrees: Math.round(turn.degrees.length() * 10) / 10,
      before: Math.round(before * 1000) / 10,
      after: Math.round(after * 1000) / 10,
    };
  }
  for (const { save } of legMeshes) save();
  return { arms, legs, moveArms };
};
