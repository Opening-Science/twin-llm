import { Box3, type Bone, type Material, type Mesh, type Object3D, Vector3 } from "three";

import { type ScanFrame } from "@/packages/anatomy/fit";
import { type AtlasScheme } from "@/packages/anatomy/manifest";

/**
 * What the fit needs from a loaded BodyLoop scan: its box (SkinnedMesh-aware,
 * the same box the camera fit uses), its floor and height, the measured stature
 * when it is plausible, and the midpoint of
 * the two hip joints from its 31-joint skeleton when that is plausible. The
 * rigged ANNY demo bodies name their hip joints differently (`ANNY_HIPS`); the
 * caller says which skeletons to look for (`hipJointsFor`).
 */
const findBone = (root: Object3D, suffix: string): Object3D | null => {
  let found: Object3D | null = null;
  const wanted = suffix.toLowerCase();
  root.traverse((object) => {
    if (!found && (object as Bone).isBone && object.name.toLowerCase().endsWith(wanted)) {
      found = object;
    }
  });
  return found;
};

/**
 * A measured stature is used only when it fits the scan's box: the box adds
 * hair, so stature can be a little lower, never clearly higher.
 */
const STATURE_BAND: readonly [number, number] = [0.85, 1.02];

export const plausibleStature = (
  stature: number | null,
  boxHeight: number,
): number | null =>
  stature !== null &&
  Number.isFinite(stature) &&
  boxHeight > 0 &&
  stature >= boxHeight * STATURE_BAND[0] &&
  stature <= boxHeight * STATURE_BAND[1]
    ? stature
    : null;

type HipJoints = readonly [left: string, right: string];
/** A BodyLoop scan's hip joints (a Mixamo skeleton). */
export const BODYLOOP_HIPS: HipJoints = ["LeftUpLeg", "RightUpLeg"];
/** The rigged ANNY demo bodies' hip joints. */
export const ANNY_HIPS: HipJoints = ["upperleg01L", "upperleg01R"];

/**
 * Which hip joints to anchor an atlas at. HRA is anchored at ANNY's hips too:
 * without them the demo bodies fell back to the box centre, which put HRA
 * male's brain about 4 cm forward in the head. BodyParts3D keeps the box centre
 * on ANNY, where the hips would push its head further back on the female body.
 */
export const hipJointsFor = (scheme: AtlasScheme): readonly HipJoints[] =>
  scheme === "hra" ? [BODYLOOP_HIPS, ANNY_HIPS] : [BODYLOOP_HIPS];

/** Hip joints sit at about 0.53 of body height; anything far off is a bad rig. */
const HIP_BAND: readonly [number, number] = [0.4, 0.65];

export const readScanFrame = (
  root: Object3D,
  measuredStature: number | null = null,
  hipJoints: readonly HipJoints[] = [BODYLOOP_HIPS],
): ScanFrame => {
  root.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(root);
  const floorZ = box.min.z;
  const height = box.max.z - box.min.z;
  const stature = plausibleStature(measuredStature, height);
  const pair = hipJoints
    .map(([l, r]) => [findBone(root, l), findBone(root, r)] as const)
    .find(([l, r]) => l !== null && r !== null);
  const [left, right] = pair ?? [null, null];
  if (!left || !right || !(height > 0)) {
    return { box, floorZ, height, stature, hipMidpoint: null };
  }

  const mid = left
    .getWorldPosition(new Vector3())
    .add(right.getWorldPosition(new Vector3()))
    .multiplyScalar(0.5);
  const relative = (mid.z - floorZ) / height;
  const inside =
    mid.x >= box.min.x && mid.x <= box.max.x && mid.y >= box.min.y && mid.y <= box.max.y;
  const plausible = relative >= HIP_BAND[0] && relative <= HIP_BAND[1] && inside;
  return { box, floorZ, height, stature, hipMidpoint: plausible ? mid : null };
};

/** Every material on the scan's meshes, once, for the glass fade. */
export const collectScanMaterials = (root: Object3D): readonly Material[] => {
  const found = new Set<Material>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) {
      found.add(material);
    }
  });
  return [...found];
};
