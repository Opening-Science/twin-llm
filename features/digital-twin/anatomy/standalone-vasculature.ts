import {
  Box3,
  BufferAttribute,
  type BufferGeometry,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { atlasApiUrl, type AtlasId, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import { disposeObject3D } from "../dispose-object";
import { type BodySex } from "./atlas-sex";
import { heartVertexMask, heartWorldBox } from "./heart-geometry";
import { holdAtlasGltf, loadAtlasGltf } from "./load-atlas";
import {
  bodyParts3dAnatomy,
  fitVessels,
  hraAnatomy,
  maleOnlyVertices,
  structuresOf,
  type VesselFit,
} from "./vessel-fit";

const VESSEL_FRAME = "vesselFrame";

const fittedNames = new WeakMap<Mesh, readonly string[]>();
/**
 * BodyParts3D's structure names for vessels fitted to an atlas's anatomy, by
 * their `_structure` id: what `matchLimbs` reads the arm joints from. Null for
 * any other mesh.
 */
export const fittedVesselNames = (mesh: Mesh): readonly string[] | null =>
  fittedNames.get(mesh) ?? null;

/**
 * Moves a point given in BodyParts3D's frame to where the anatomy fit put the
 * vessels around it, still in that frame, so `vesselFrameOf` then carries it
 * onto them. Changes `point` in place.
 */
export type VesselWarp = (point: Vector3) => void;

const fittedWarps = new WeakMap<Object3D, VesselWarp>();
/**
 * How the vessels in `root` were bent past their frame when fitted to its
 * anatomy: what the particles riding them need on top of `vesselFrameOf`.
 * Null when the frame alone placed them.
 */
export const vesselWarpOf = (root: Object3D): VesselWarp | null =>
  fittedWarps.get(root) ?? null;

/** The anatomy fit that placed the vessels in a root, and the step from fit space into that root. */
export type RootFit = Readonly<{ fit: VesselFit; intoRoot: Matrix4 }>;

const rootFits = new WeakMap<Object3D, RootFit>();
/**
 * The anatomy fit that bent BodyParts3D's vessels into `root`: other
 * BodyParts3D structures (the bones, when the twin is taken apart) are placed
 * by the same fit, so they meet the vessels. Null when the vessels were not
 * fitted.
 */
export const vesselFitOf = (root: Object3D): RootFit | null => rootFits.get(root) ?? null;

/**
 * Adds a later move of the fitted vessels to `root`'s warp, given in the
 * root's own frame (the arms turned onto the nerves, `limb-match.ts`), so the
 * particles follow it too. Nothing when the vessels were not fitted.
 */
export const followVesselMove = (root: Object3D, move: (point: Vector3) => void) => {
  const warp = fittedWarps.get(root);
  const frame = vesselFrameOf(root);
  if (!warp || !frame) return;
  root.updateMatrixWorld(true);
  fittedWarps.set(root, thenInRoot(warp, root.matrixWorld.clone().multiply(frame), move));
};

/** `warp`, then `move` in the root's frame, which `intoRoot` leads into. */
export const thenInRoot = (
  warp: VesselWarp,
  intoRoot: Matrix4,
  move: (point: Vector3) => void,
): VesselWarp => {
  const outOfRoot = intoRoot.clone().invert();
  return (point) => {
    warp(point);
    move(point.applyMatrix4(intoRoot));
    point.applyMatrix4(outOfRoot);
  };
};

/**
 * The fit as a `VesselWarp`: from BodyParts3D's frame into world space, through
 * the fit, then back out through the fit's overall step, which the frame holds.
 */
export const warpInFrame = (
  fit: VesselFit,
  bodyWorld: Matrix4,
  sideAt: (point: Vector3) => -1 | 0 | 1 | null = () => null,
): VesselWarp => {
  const intoWorld = bodyWorld.clone();
  const outOfFit = bodyWorld.clone().invert().multiply(fit.registration.clone().invert());
  const normal = new Vector3();
  return (point) => {
    point.applyMatrix4(intoWorld);
    fit.warp(point, normal.set(0, 1, 0), sideAt(point) ?? fit.sideOf(point));
    point.applyMatrix4(outOfFit);
  };
};

/**
 * Where BodyParts3D's frame sits in `root`'s own frame after its vessels were
 * moved in: what the vessel particles, authored on BodyParts3D, need to run
 * along them. Null on an atlas whose vessels are its own.
 */
export const vesselFrameOf = (root: Object3D): Matrix4 | null => {
  const frame: unknown = root.userData[VESSEL_FRAME];
  return frame instanceof Matrix4 ? frame : null;
};

/**
 * Each vertex's leg, by the named vessel it belongs to: its own "left" or
 * "right", else where its centre lies.
 */
const vesselSides = (
  geometry: BufferGeometry,
  fit: VesselFit,
  fromWorld: Matrix4,
  names: readonly string[] | null,
) => {
  const position = geometry.getAttribute("position");
  const structure = geometry.getAttribute("_structure");
  if (!structure) return () => 0 as const;
  const sums = new Map<number, { centre: Vector3; count: number }>();
  const point = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const id = structure.getX(i);
    const sum = sums.get(id) ?? { centre: new Vector3(), count: 0 };
    sum.centre.add(point.fromBufferAttribute(position, i).applyMatrix4(fromWorld));
    sum.count += 1;
    sums.set(id, sum);
  }
  const sides = new Map<number, -1 | 0 | 1>();
  for (const [id, { centre, count }] of sums) {
    const name = names?.[id] ?? "";
    if (name.startsWith("left ")) sides.set(id, 1);
    else if (name.startsWith("right ")) sides.set(id, -1);
    else sides.set(id, fit.sideOf(centre.divideScalar(count)));
  }
  return (vertex: number) => sides.get(structure.getX(vertex)) ?? 0;
};

/** Cells (m) for finding the vessel a particle runs in. */
const SIDE_CELL = 0.005;

/**
 * The leg of the vessel nearest a world-space point, as `vesselSides` gave it:
 * so a particle follows the vessel it rides in, not the leg its own place
 * suggests where the two legs' vessels meet. Kept vertices only; null when
 * none is within a cell or so.
 */
const sideByPlace = (
  geometry: BufferGeometry,
  fromWorld: Matrix4,
  sideOfVertex: (vertex: number) => -1 | 0 | 1,
  kept: (vertex: number) => boolean,
) => {
  const position = geometry.getAttribute("position");
  const cells = new Map<number, { at: Vector3; side: -1 | 0 | 1 }>();
  const cellOf = (value: number) => Math.floor(value / SIDE_CELL);
  // One number per cell; exact within ±500 cells (2.5 m) of the origin.
  const keyOf = (x: number, y: number, z: number) =>
    ((x + 512) * 1024 + (y + 512)) * 1024 + z + 512;
  const point = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    if (!kept(i)) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(fromWorld);
    const key = keyOf(cellOf(point.x), cellOf(point.y), cellOf(point.z));
    if (!cells.has(key)) cells.set(key, { at: point.clone(), side: sideOfVertex(i) });
  }
  return (at: Vector3): -1 | 0 | 1 | null => {
    const [x, y, z] = [cellOf(at.x), cellOf(at.y), cellOf(at.z)];
    let best: -1 | 0 | 1 | null = null;
    let bestDistance = Infinity;
    for (let dx = -1; dx <= 1; dx += 1)
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dz = -1; dz <= 1; dz += 1) {
          const cell = cells.get(keyOf(x + dx, y + dy, z + dz));
          const distance = cell ? cell.at.distanceToSquared(at) : Infinity;
          if (cell && distance < bestDistance) {
            best = cell.side;
            bestDistance = distance;
          }
        }
    return best;
  };
};

/** Bakes `fit` into world-space copies of the vessel vertices, then into `organs`' frame. */
const bakeFit = (
  geometry: BufferGeometry,
  fit: VesselFit,
  fromWorld: Matrix4,
  intoOrgans: Matrix4,
  sideOfVertex: (vertex: number) => -1 | 0 | 1,
) => {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const positions = new Float32Array(position.count * 3);
  const normals = normal ? new Float32Array(position.count * 3) : null;
  const toWorldNormal = new Matrix4().extractRotation(fromWorld);
  const intoOrgansNormal = new Matrix4().extractRotation(intoOrgans);
  const point = new Vector3();
  const direction = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i).applyMatrix4(fromWorld);
    if (normal)
      direction.fromBufferAttribute(normal, i).applyMatrix4(toWorldNormal).normalize();
    else direction.set(0, 1, 0);
    fit.warp(point, direction, sideOfVertex(i));
    point.applyMatrix4(intoOrgans).toArray(positions, i * 3);
    if (normals)
      direction
        .applyMatrix4(intoOrgansNormal)
        .normalize()
        .toArray(normals, i * 3);
  }
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  if (normals) geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
};

/**
 * Moves BodyParts3D's vessels into `organs`; returns their frame there
 * (`vesselFrameOf`). By default they are registered at the heart and scaled by
 * stature, one matrix. With `fitToAnatomy` they are fitted to the atlas's
 * brain, trachea, heart, spine and legs instead (`vessel-fit.ts`); the frame is
 * then the fit's overall step only, and `vesselWarpOf` carries particles
 * authored on BodyParts3D the rest of the way.
 */
export function replaceStandaloneVasculature(
  organs: Object3D,
  body: Object3D,
  fitToAnatomy = false,
): Matrix4 {
  const cardiovascular = body.children.find(
    (node): node is Mesh =>
      node instanceof Mesh && node.userData.system === "cardiovascular",
  );
  const nativeVessels: Mesh[] = [];
  const heart = new Box3();
  organs.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const rawGroup = groupKey(node.userData, node.name);
    const group = rawGroup && normaliseGroup(rawGroup);
    if (group === "bloodvasculature") nativeVessels.push(node);
    if (group === "heart") heart.expandByObject(node);
  });

  const mask = cardiovascular && heartVertexMask(cardiovascular);
  const sourceHeart = cardiovascular && heartWorldBox(cardiovascular, true);
  const index = cardiovascular?.geometry.index;
  const nativeVessel = nativeVessels[0];
  if (
    !cardiovascular ||
    !mask ||
    !index ||
    !sourceHeart ||
    heart.isEmpty() ||
    !nativeVessel
  )
    throw new Error("Reference atlas is missing indexed vessels or heart landmarks.");

  // The heart is the atlas's own; a female atlas drops the male donor's genital vessels.
  const male = maleOnlyVertices(organs, cardiovascular);
  const dropped = (vertex: number) => mask[vertex] === 1 || male?.[vertex] === 1;
  const triangles = new Uint32Array(index.count);
  let length = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (!dropped(a) && !dropped(b) && !dropped(c)) {
      triangles[length++] = a;
      triangles[length++] = b;
      triangles[length++] = c;
    }
  }
  const height = (root: Object3D) =>
    new Box3().setFromObject(root).getSize(new Vector3()).y;
  const scale = height(organs) / height(body);
  if (!length || !Number.isFinite(scale) || scale <= 0)
    throw new Error("Reference atlas has no usable vessel geometry.");

  // Register the two illustrative reference donors at the heart, scaling by stature.
  const offset = heart
    .getCenter(new Vector3())
    .addScaledVector(sourceHeart.getCenter(new Vector3()), -scale);
  const registration = new Matrix4().makeScale(scale, scale, scale).setPosition(offset);
  const geometry = cardiovascular.geometry
    .clone()
    .setIndex(new BufferAttribute(triangles.subarray(0, length), 1));
  const vessels = new Mesh(geometry);
  vessels.name = nativeVessel.name;
  vessels.userData = nativeVessel.userData;
  organs.updateWorldMatrix(true, false);
  body.updateWorldMatrix(true, true);
  const fromOrgans = organs.matrixWorld.clone().invert();
  const source = fitToAnatomy ? bodyParts3dAnatomy(body, cardiovascular) : null;
  const target = source && hraAnatomy(organs);
  const fit = source && target ? fitVessels(source, target) : null;
  if (fitToAnatomy && !fit)
    console.warn("[anatomy] Vessels registered at the heart: anatomy landmarks missing.");
  const intoOrgans = fromOrgans.clone().multiply(fit?.registration ?? registration);
  const names = structuresOf(cardiovascular);
  if (fit) {
    const sideOfVertex = vesselSides(geometry, fit, cardiovascular.matrixWorld, names);
    const sideAt = sideByPlace(
      geometry,
      cardiovascular.matrixWorld,
      sideOfVertex,
      (vertex) => !dropped(vertex),
    );
    bakeFit(geometry, fit, cardiovascular.matrixWorld, fromOrgans, sideOfVertex);
    if (names) fittedNames.set(vessels, names);
    rootFits.set(organs, { fit, intoRoot: fromOrgans.clone() });
    fittedWarps.set(organs, warpInFrame(fit, body.matrixWorld, sideAt));
  } else vessels.applyMatrix4(intoOrgans.clone().multiply(cardiovascular.matrixWorld));
  for (const native of nativeVessels) {
    native.removeFromParent();
    disposeObject3D(native);
  }
  organs.add(vessels);
  return intoOrgans.multiply(body.matrixWorld);
}

/**
 * Your Twin's female demo body on HRA female shows BodyParts3D's vessels, head
 * to feet, as the male view does; HRA's own run only from the hips to the
 * head. Not on the Blender-fitted atlas, whose limbs are turned, nor where
 * BodyParts3D is known not to be installed: HRA's own vessels show then, with
 * no BodyParts3D credit.
 */
export const fullBodyVesselsOn = (
  context: Readonly<{
    demo: boolean;
    sex: BodySex | null;
    atlasId: AtlasId;
    fitted: boolean;
    /** null until the status route has answered. */
    installed: Readonly<Record<AtlasId, boolean>> | null;
  }>,
): boolean =>
  context.demo &&
  context.sex === "female" &&
  context.atlasId === "hra-f" &&
  !context.fitted &&
  context.installed?.bodyparts3d !== false;

/** Where the vessels come from. */
export const VESSEL_SOURCE_URL = atlasApiUrl(DEFAULT_ATLAS_ID);

/**
 * The HRA atlas at `url` with BodyParts3D's vessels in place of its own. The
 * BodyParts3D load is freed once the vessels are copied out; when the HRA
 * atlas fails it is held instead, since the caller falls back to BodyParts3D
 * and takes it.
 */
export async function loadStandaloneVascularAtlas(
  url: string,
  onProgress: (fraction: number | null) => void,
  isCancelled: () => boolean = () => false,
  fitToAnatomy = false,
) {
  const [primary, supplement] = await Promise.allSettled([
    loadAtlasGltf(url, onProgress, isCancelled),
    loadAtlasGltf(VESSEL_SOURCE_URL, () => undefined, isCancelled),
  ]);
  const release = (source: GLTF) => disposeObject3D(source.scene);
  if (primary.status === "rejected") {
    if (supplement.status === "fulfilled")
      holdAtlasGltf(VESSEL_SOURCE_URL, supplement.value);
    throw primary.reason;
  }
  if (supplement.status === "fulfilled") {
    try {
      const { scene } = primary.value;
      scene.userData[VESSEL_FRAME] = replaceStandaloneVasculature(
        scene,
        supplement.value.scene,
        fitToAnatomy,
      );
    } catch (error) {
      console.warn(
        "[anatomy] Using native HRA vessels: could not prepare BodyParts3D vessels.",
        error,
      );
    } finally {
      release(supplement.value);
    }
  } else {
    console.warn(
      "[anatomy] Using native HRA vessels: could not load BodyParts3D vessels.",
      supplement.reason,
    );
  }
  return primary.value;
}
