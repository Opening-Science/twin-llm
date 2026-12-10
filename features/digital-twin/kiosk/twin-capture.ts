import { type Camera, type Vector3 } from "three";

/**
 * One front-facing frame of the twin (#1018), as a pure step around a
 * render: turn the camera about its up axis by `turn` around `target`,
 * render and read, then put the camera back exactly as it was, whatever
 * the render did. Kept apart from the Canvas so it can be tested.
 */
export const captureTurned = (
  camera: Camera,
  target: Vector3,
  turn: number,
  renderAndRead: () => string | null,
): string | null => {
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  const offset = position.clone().sub(target).applyAxisAngle(camera.up, turn);
  camera.position.copy(target).add(offset);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  try {
    return renderAndRead();
  } catch {
    return null;
  } finally {
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.updateMatrixWorld();
  }
};
