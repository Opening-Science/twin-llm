import { Box3, Mesh, type Object3D, Vector3 } from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { type AtlasId } from "@/packages/anatomy/manifest";
import { hasNerves, isNerveGroup, nervesApiUrl } from "@/packages/anatomy/nerves";

import { disposeObject3D } from "../dispose-object";
import { type AnatomyLoad } from "./anatomy-state";
import { matchLimbs } from "./limb-match";
import { loadAtlasGltf } from "./load-atlas";
import { type PreparedAtlas } from "./prepare-atlas";
import { joinRootsToCord } from "./root-fit";
import { fittedVesselNames, followVesselMove } from "./standalone-vasculature";

export type LoadAtlas = (
  url: string,
  onProgress: (fraction: number | null) => void,
  isCancelled: () => boolean,
) => Promise<GLTF>;

/**
 * Moves the nerve file's nodes into the atlas scene, keeping where they sit:
 * the file was fitted in the atlas's own frame. Their HRA-style group keys
 * (`#VHFBrachialPlexus`) make `prepareAtlas` treat them as nervous-system
 * organs, so the colour, the Nervous toggle, highlight and picking apply.
 * The spinal nerve roots are then joined to the atlas's cord (`root-fit.ts`).
 */
export const addPeripheralNerves = (atlas: Object3D, nerves: Object3D): void => {
  atlas.updateMatrixWorld(true);
  nerves.updateMatrixWorld(true);
  for (const node of [...nerves.children]) atlas.attach(node);
  // The roots meet the atlas's own cord first (#1068); the limbs are matched after.
  joinRootsToCord(atlas);
  matchFittedLimbs(atlas);
};

/**
 * When the atlas carries BodyParts3D's vessels fitted to its anatomy (Your
 * Twin's female demo body), puts them and the nerves in the same arms and
 * legs (`limb-match.ts`). Any other atlas is left as it is.
 */
const matchFittedLimbs = (atlas: Object3D) => {
  let vessels: Mesh | null = null;
  atlas.traverse((node) => {
    if (!vessels && node instanceof Mesh && fittedVesselNames(node)) vessels = node;
  });
  const names = vessels && fittedVesselNames(vessels);
  if (!vessels || !names) return;
  const match = matchLimbs(atlas, vessels, names);
  if (!match) {
    console.warn(
      "[anatomy] Vessels and nerves left apart in the limbs: landmarks missing.",
    );
    return;
  }
  // The particles riding the arm vessels follow them.
  followVesselMove(atlas, match.moveArms);
};

/**
 * `load` with the atlas's peripheral nerves added, when that atlas has a
 * nerve file. A missing or broken nerve file leaves the atlas as it was.
 */
export const withPeripheralNerves = (
  load: LoadAtlas,
  atlasId: AtlasId,
  loadNerves: LoadAtlas = loadAtlasGltf,
): LoadAtlas => {
  if (!hasNerves(atlasId)) return load;
  const url = nervesApiUrl(atlasId);
  return async (atlasUrl, onProgress, isCancelled) => {
    const [atlas, nerves] = await Promise.allSettled([
      load(atlasUrl, onProgress, isCancelled),
      loadNerves(url, () => undefined, isCancelled),
    ]);
    if (atlas.status === "rejected") {
      if (nerves.status === "fulfilled") disposeObject3D(nerves.value.scene);
      throw atlas.reason;
    }
    if (nerves.status === "fulfilled") {
      addPeripheralNerves(atlas.value.scene, nerves.value.scene);
    }
    return atlas.value;
  };
};

/**
 * The nerves reach out into the arms, so the atlas box's x and z come from
 * the atlas's own parts again: with or without the nerves, the atlas sits
 * where it always did. Unchanged when there are no nerves.
 */
export const keepAtlasFrame = (atlas: PreparedAtlas): PreparedAtlas => {
  if (!atlas.parts.some((part) => isNerveGroup(part.group))) return atlas;
  const kept = new Box3();
  for (const part of atlas.parts) {
    if (!isNerveGroup(part.group)) kept.expandByObject(part.mesh);
  }
  if (kept.isEmpty()) return atlas;
  return {
    ...atlas,
    box: new Box3(
      new Vector3(kept.min.x, atlas.box.min.y, kept.min.z),
      new Vector3(kept.max.x, atlas.box.max.y, kept.max.z),
    ),
  };
};

/** Whether the loaded atlas shows peripheral nerves, so their credit shows with them. */
export const hasPeripheralNerves = (load: AnatomyLoad): boolean =>
  load.kind === "ready" && load.groups.some((group) => isNerveGroup(group.key));
