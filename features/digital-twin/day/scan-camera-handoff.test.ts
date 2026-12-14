import { expect, test } from "bun:test";
import { Box3, PerspectiveCamera, Vector3 } from "three";

import { fitAtlasToScan, type ScanFrame } from "@/packages/anatomy/fit";
import { captureScanCamera } from "./scan-camera-handoff";

test.each([
  [360, 640, -3],
  [640, 500, 2],
  [500, 700, 0.6],
])(
  "preserves projected atlas anchors for a %ix%i viewport at camera depth %f",
  (width, height, y) => {
    const frame: ScanFrame = {
      box: new Box3(new Vector3(-0.4, -0.3, 0), new Vector3(0.4, 0.3, 1.8)),
      floorZ: 0,
      height: 1.8,
      stature: null,
      hipMidpoint: null,
    };
    const fit = fitAtlasToScan(
      {
        box: new Box3(new Vector3(-0.3, 0, -0.2), new Vector3(0.3, 1.5, 0.2)),
        hipAnchor: null,
        mirrorX: false,
      },
      frame,
    );
    expect(fit.ok).toBe(true);
    const camera = new PerspectiveCamera(40, width / height, 0.02, 30);
    const target = new Vector3(0.17, 0.04, 0.94);
    camera.up.set(0, 0, 1);
    camera.position.set(0.16, y, 1.15);
    camera.zoom = 1.4;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const handoff = captureScanCamera(frame, camera, target);
    expect(handoff).not.toBeNull();
    if (!handoff) return;
    expect(handoff.target.toArray()).toEqual(target.toArray());
    const anchors = [
      [new Vector3(0, 0, 0), new Vector3(0, 0, 0)],
      [new Vector3(0.2, 1, 0.1), new Vector3(0.24, -0.12, 1.2)],
    ] as const;
    for (const [atlasAnchor, scanAnchor] of anchors) {
      const scan = scanAnchor.clone().project(camera);
      const atlas = atlasAnchor.clone().applyMatrix4(fit.matrix).project(handoff.camera);
      expect(
        Math.hypot((scan.x - atlas.x) * width, (scan.y - atlas.y) * height) / 2,
      ).toBeLessThan(0.01);
    }
    camera.position.set(10, 10, 10);
    target.set(1, 1, 1);
    expect(handoff.camera.position.y).toBe(y);
    expect(handoff.target.x).toBeCloseTo(0.17);
  },
);

test("does not capture an empty scan", () => {
  const frame = {
    box: new Box3(),
    floorZ: 0,
    height: 0,
    stature: null,
    hipMidpoint: null,
  };
  expect(captureScanCamera(frame, new PerspectiveCamera(), new Vector3())).toBeNull();
});
