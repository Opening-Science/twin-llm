import { type Object3D, type SkinnedMesh } from "three";

const isSkinnedMesh = (object: Object3D): object is SkinnedMesh =>
  (object as SkinnedMesh).isSkinnedMesh === true;

/**
 * A skinned BodyLoop scan's bounds come from its bone matrices, which three
 * fills only when it first renders. Asked for earlier (the camera fit, the
 * frustum test), they collapse to a point and stay cached, so the body can be
 * framed or culled wrongly. This sets the world matrices and the bones, then
 * works the box and sphere out again from the posed mesh. Scans without bones
 * are left as they are.
 */
export const prepareSkinnedBounds = (root: Object3D): number => {
  root.updateWorldMatrix(true, true);
  let skinned = 0;
  root.traverse((object) => {
    if (!isSkinnedMesh(object)) return;
    object.skeleton.update();
    object.computeBoundingBox();
    object.computeBoundingSphere();
    skinned += 1;
  });
  return skinned;
};
