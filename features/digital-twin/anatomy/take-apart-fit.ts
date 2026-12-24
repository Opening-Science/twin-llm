import { type Matrix4, Mesh, type Object3D } from "three";

import { type RootFit, vesselFitOf } from "./standalone-vasculature";
import {
  type AtlasAnatomy,
  bodyParts3dAnatomy,
  fitVessels,
  hraAnatomy,
} from "./vessel-fit";

type Kept = Readonly<{ anatomy: AtlasAnatomy; intoRoot: Matrix4 }>;
const kept = new WeakMap<Object3D, Kept>();

/**
 * Reads an HRA atlas's landmarks before `prepareAtlas` drops its skin, so the
 * take-apart slider can later fit BodyParts3D's bones to it (#935). Nothing
 * when a landmark is missing.
 */
export const keepAtlasAnatomy = (root: Object3D): void => {
  root.updateMatrixWorld(true);
  const anatomy = hraAnatomy(root);
  if (anatomy) kept.set(root, { anatomy, intoRoot: root.matrixWorld.clone().invert() });
};

/**
 * The fit that places BodyParts3D in `root`: the one its vessels were placed
 * by, when they were (so bones and vessels meet), else one made now from the
 * landmarks kept at load. Null when neither is there.
 */
export const takeApartFit = (root: Object3D, bodyParts3d: Object3D): RootFit | null => {
  const fitted = vesselFitOf(root);
  if (fitted) return fitted;
  const target = kept.get(root);
  let vessels: Mesh | null = null;
  bodyParts3d.updateMatrixWorld(true);
  bodyParts3d.traverse((node) => {
    if (node instanceof Mesh && node.userData.system === "cardiovascular")
      vessels ??= node;
  });
  const source = vessels ? bodyParts3dAnatomy(bodyParts3d, vessels) : null;
  const fit = source && target ? fitVessels(source, target.anatomy) : null;
  return fit && target ? { fit, intoRoot: target.intoRoot } : null;
};
