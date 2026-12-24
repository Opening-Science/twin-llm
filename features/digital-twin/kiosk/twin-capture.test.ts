import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";

import { capturePixelRatio, captureTurned, twinDrawn } from "./twin-capture";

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

describe("when there is a twin to save (twinDrawn)", () => {
  test("the demo body waits for its organs too; a scan only for itself", () => {
    expect(twinDrawn({ body: "loading", anatomy: "ready", sweeps: true })).toBe(
      "loading",
    );
    expect(twinDrawn({ body: "ready", anatomy: "loading", sweeps: true })).toBe(
      "loading",
    );
    expect(twinDrawn({ body: "ready", anatomy: "idle", sweeps: true })).toBe("loading");
    expect(twinDrawn({ body: "ready", anatomy: "ready", sweeps: true })).toBe("drawn");
    expect(twinDrawn({ body: "ready", anatomy: "loading", sweeps: false })).toBe("drawn");
  });

  test("organs that failed to load do not hold Save; a body that failed is none", () => {
    expect(twinDrawn({ body: "ready", anatomy: "error", sweeps: true })).toBe("drawn");
    expect(twinDrawn({ body: "failed", anatomy: "ready", sweeps: true })).toBe("failed");
  });
});

describe("the capture's pixel ratio (capturePixelRatio)", () => {
  test("a twin drawn smaller than the saved card's box is captured larger", () => {
    // A 380 px tall canvas at one pixel per point: 875 / 380, rounded up to a quarter.
    expect(capturePixelRatio(380, 1)).toBe(2.5);
    expect(capturePixelRatio(380, 1) * 380).toBeGreaterThanOrEqual(700);
  });

  test("never below the screen's own ratio, never above three", () => {
    expect(capturePixelRatio(2000, 1.5)).toBe(1.5);
    expect(capturePixelRatio(100, 1)).toBe(3);
  });

  test("a canvas with no height keeps the screen's ratio", () => {
    expect(capturePixelRatio(0, 1.5)).toBe(1.5);
    expect(capturePixelRatio(Number.NaN, 2)).toBe(2);
  });
});
