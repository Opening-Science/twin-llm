import { Box3, BufferAttribute, Matrix4, Mesh, type Object3D, Vector3 } from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { atlasApiUrl, type AtlasId, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import { disposeObject3D } from "../dispose-object";
import { type BodySex } from "./atlas-sex";
import { heartVertexMask, heartWorldBox } from "./heart-geometry";
import { holdAtlasGltf, loadAtlasGltf } from "./load-atlas";

const VESSEL_FRAME = "vesselFrame";

/**
 * Where BodyParts3D's frame sits in `root`'s own frame after its vessels were
 * moved in: what the vessel particles, authored on BodyParts3D, need to run
 * along them. Null on an atlas whose vessels are its own.
 */
export const vesselFrameOf = (root: Object3D): Matrix4 | null => {
  const frame: unknown = root.userData[VESSEL_FRAME];
  return frame instanceof Matrix4 ? frame : null;
};

/** Moves BodyParts3D's vessels into `organs`; returns their frame there (`vesselFrameOf`). */
export function replaceStandaloneVasculature(organs: Object3D, body: Object3D): Matrix4 {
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

  const triangles = new Uint32Array(index.count);
  let length = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (!mask[a] && !mask[b] && !mask[c]) {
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
  body.updateWorldMatrix(true, false);
  const intoOrgans = organs.matrixWorld.clone().invert().multiply(registration);
  vessels.applyMatrix4(intoOrgans.clone().multiply(cardiovascular.matrixWorld));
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
 * head. Not on the Blender-fitted atlas, whose limbs are turned.
 */
export const fullBodyVesselsOn = (
  context: Readonly<{
    demo: boolean;
    sex: BodySex | null;
    atlasId: AtlasId;
    fitted: boolean;
  }>,
): boolean =>
  context.demo &&
  context.sex === "female" &&
  context.atlasId === "hra-f" &&
  !context.fitted;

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
