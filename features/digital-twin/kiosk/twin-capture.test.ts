import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";

import { captureTurned } from "./twin-capture";

const sideOn = () => {
  const camera = new PerspectiveCamera(35, 9 / 16, 0.01, 40);
  camera.position.set(3, 1.2, 0);
  camera.lookAt(0, 1, 0);
  return camera;
};

describe("captureTurned (review, #1022)", () => {
  test("renders from the front, then puts the camera back exactly", () => {
    const camera = sideOn();
    const before = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
    };
    let seen: Vector3 | null = null;
    const url = captureTurned(camera, new Vector3(0, 1, 0), -Math.PI / 2, () => {
      seen = camera.position.clone();
      return "data:image/png;base64,AA";
    });
    expect(url).toBe("data:image/png;base64,AA");
    // A quarter turn back about +Y takes the side-on camera (+X) to the front (+Z).
    expect(seen!.x).toBeCloseTo(0, 6);
    expect(seen!.z).toBeCloseTo(3, 6);
    expect(seen!.y).toBeCloseTo(1.2, 6);
    expect(camera.position.equals(before.position)).toBe(true);
    expect(camera.quaternion.equals(before.quaternion)).toBe(true);
  });

  test("a failed read still puts the camera back, and gives null", () => {
    const camera = sideOn();
    const position = camera.position.clone();
    const url = captureTurned(camera, new Vector3(0, 1, 0), 1, () => {
      throw new Error("tainted canvas");
    });
    expect(url).toBeNull();
    expect(camera.position.equals(position)).toBe(true);
  });
});
