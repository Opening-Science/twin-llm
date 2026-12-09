import { Box3, BufferAttribute, Matrix4, Mesh, type Object3D, Vector3 } from "three";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { atlasApiUrl, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import { disposeObject3D } from "../dispose-object";
import { heartVertexMask, heartWorldBox } from "./heart-geometry";
import { loadAtlasGltf } from "./load-atlas";

export function replaceStandaloneVasculature(organs: Object3D, body: Object3D): void {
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
  vessels.applyMatrix4(
    organs.matrixWorld
      .clone()
      .invert()
      .multiply(registration)
      .multiply(cardiovascular.matrixWorld),
  );
  for (const native of nativeVessels) {
    native.removeFromParent();
    disposeObject3D(native);
  }
  organs.add(vessels);
}

export async function loadStandaloneVascularAtlas(
  url: string,
  onProgress: (fraction: number | null) => void,
) {
  const [primary, supplement] = await Promise.allSettled([
    loadAtlasGltf(url, onProgress),
    loadAtlasGltf(atlasApiUrl(DEFAULT_ATLAS_ID), () => undefined),
  ]);
  if (primary.status === "rejected") {
    if (supplement.status === "fulfilled") disposeObject3D(supplement.value.scene);
    throw primary.reason;
  }
  if (supplement.status === "fulfilled") {
    try {
      replaceStandaloneVasculature(primary.value.scene, supplement.value.scene);
    } catch (error) {
      console.warn(
        "[anatomy] Using native HRA vessels: could not prepare BodyParts3D vessels.",
        error,
      );
    } finally {
      disposeObject3D(supplement.value.scene);
    }
  } else {
    console.warn(
      "[anatomy] Using native HRA vessels: could not load BodyParts3D vessels.",
      supplement.reason,
    );
  }
  return primary.value;
}
