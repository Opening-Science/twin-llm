import { type PerspectiveCamera, type Vector3 } from "three";

import { type ScanFrame } from "@/packages/anatomy/fit";

export type ScanCameraHandoff = Readonly<{
  frame: ScanFrame;
  camera: PerspectiveCamera;
  target: Vector3;
}>;

export function captureScanCamera(
  frame: ScanFrame,
  camera: PerspectiveCamera,
  target: Vector3,
): ScanCameraHandoff | null {
  if (
    frame.box.isEmpty() ||
    !Number.isFinite(frame.height) ||
    frame.height <= 0 ||
    ![
      ...camera.position.toArray(),
      ...camera.quaternion.toArray(),
      ...target.toArray(),
    ].every(Number.isFinite)
  ) {
    return null;
  }
  return { frame, camera: camera.clone(), target: target.clone() };
}
