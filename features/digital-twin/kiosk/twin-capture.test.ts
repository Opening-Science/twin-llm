import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";

import { POSTER_TWIN } from "../recap/recap-save";
import {
  captureAtRatio,
  capturePixelRatio,
  captureTurned,
  twinDrawn,
} from "./twin-capture";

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
  test("a loaded body is a twin, organs still loading or not", () => {
    expect(twinDrawn("ready")).toBe("drawn");
  });

  test("a body still loading is waited for; one that failed is none", () => {
    expect(twinDrawn("loading")).toBe("loading");
    expect(twinDrawn("failed")).toBe("failed");
  });
});

describe("the capture's pixel ratio (capturePixelRatio)", () => {
  const box = POSTER_TWIN.bottom - POSTER_TWIN.top;

  test("a twin drawn smaller than the poster's box is captured large enough for it", () => {
    // The closing card's canvas in the film: 416 pt tall at one pixel per point.
    const ratio = capturePixelRatio(416, 1, box);
    expect(ratio).toBe(2.5);
    expect(ratio * 416).toBeGreaterThanOrEqual(box);
  });

  test("the cap of three still reaches the box from a canvas a third its height", () => {
    expect(capturePixelRatio(box / 3, 1, box) * (box / 3)).toBeGreaterThanOrEqual(box);
    expect(capturePixelRatio(100, 1, box)).toBe(3);
  });

  test("never below the screen's own ratio; no height keeps it", () => {
    expect(capturePixelRatio(2000, 1.5, box)).toBe(1.5);
    expect(capturePixelRatio(0, 1.5, box)).toBe(1.5);
    expect(capturePixelRatio(Number.NaN, 2, box)).toBe(2);
  });
});

describe("a capture at another ratio (captureAtRatio)", () => {
  const run = (draw: () => string | null, redraw: () => void, ratio = 2.5) => {
    const set: number[] = [];
    const redraws: number[] = [];
    const out = captureAtRatio({
      current: 1,
      ratio,
      setRatio: (next) => set.push(next),
      draw,
      redraw: () => {
        redraws.push(set.at(-1)!);
        redraw();
      },
    });
    return { out, set, redraws };
  };

  test("draws at the ratio, then puts the screen's back and draws again", () => {
    const { out, set, redraws } = run(
      () => "data:image/png;base64,synthetic",
      () => {},
    );
    expect(out).toBe("data:image/png;base64,synthetic");
    expect(set).toEqual([2.5, 1]);
    expect(redraws).toEqual([1]);
  });

  test("a render that throws (a lost context) gives no picture and never throws", () => {
    const lost = () => {
      throw new Error("synthetic: context lost");
    };
    const { out, set } = run(lost, lost);
    expect(out).toBeNull();
    expect(set).toEqual([2.5, 1]);
  });

  test("at the screen's own ratio nothing is set or redrawn", () => {
    const { set, redraws } = run(
      () => null,
      () => {},
      1,
    );
    expect(set).toEqual([]);
    expect(redraws).toEqual([]);
  });
});
