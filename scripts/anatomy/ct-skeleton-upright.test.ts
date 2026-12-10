import { describe, expect, test } from "bun:test";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { prepareSkeleton } from "@/features/digital-twin/anatomy/prepare-skeleton";
import { fitSkeletonToScan, type ScanFrame } from "@/packages/anatomy/fit";
import { skeletonFromAtlasJson } from "@/packages/anatomy/open-skeleton";

import { type SyntheticBone, syntheticSkeletonGlb } from "./synthetic-skeleton-glb";

/**
 * The CT skeleton's path from file to body, end to end: a GLB parsed by
 * GLTFLoader, atlas.json read fail-closed as the status route reads it,
 * the bones prepared and placed in a body. The GLB is synthetic (boxes
 * tagged as open-anatomy tags a build, in a CT file's frame, the spine
 * leaning forward 8°); no real CT or any mesh derived from one is used.
 */

const LEAN = (8 * Math.PI) / 180;
/** Along the spine from L5, leaning forward (+Z in the file's frame). */
const spineAt = (metres: number): [number, number, number] => [
  0.01,
  0.4 + metres * Math.cos(LEAN),
  -0.1 + metres * Math.sin(LEAN),
];
const shift = (
  [x, y, z]: readonly [number, number, number],
  [dx, dy, dz]: readonly [number, number, number],
): [number, number, number] => [x + dx, y + dy, z + dz];

const BONES: readonly SyntheticBone[] = [
  {
    name: "FMA_9921",
    term: "FMA:9921",
    label: "fifth lumbar vertebra",
    centre: spineAt(0),
    size: 0.04,
  },
  {
    name: "FMA_9165",
    term: "FMA:9165",
    label: "first thoracic vertebra",
    centre: spineAt(0.45),
    size: 0.03,
  },
  {
    name: "FMA_9918",
    term: "FMA:9918",
    label: "seventh thoracic vertebra",
    centre: spineAt(0.25),
    size: 0.035,
  },
  {
    name: "FMA_7485",
    term: "FMA:7485",
    label: "sternum",
    centre: shift(spineAt(0.3), [0, 0, 0.13]),
    size: 0.04,
  },
  {
    name: "FMA_16587",
    term: "FMA:16587",
    label: "left hip bone",
    centre: shift(spineAt(0), [0.11, -0.12, 0.02]),
    size: 0.15,
  },
  {
    name: "FMA_16586",
    term: "FMA:16586",
    label: "right hip bone",
    centre: shift(spineAt(0), [-0.11, -0.12, 0.02]),
    size: 0.15,
  },
  {
    name: "FMA_13322",
    term: "FMA:13322",
    label: "left clavicle",
    centre: shift(spineAt(0.47), [0.08, 0, 0.05]),
    size: 0.03,
  },
];

const ATLAS_JSON = JSON.stringify({
  case: "synthetic",
  girdleLeftOut: [{ label: "clavicula_left", reason: "cut by the scan's edge" }],
});

/** The male demo body's frame: 1.91 m, Z-up, hips at 0.97 m. */
const SCAN: ScanFrame = {
  box: new Box3(new Vector3(-0.3, -0.15, 0), new Vector3(0.3, 0.15, 1.91)),
  floorZ: 0,
  height: 1.91,
  stature: null,
  hipMidpoint: new Vector3(0, 0, 0.97),
};

const degrees = (radians: number): number => (radians * 180) / Math.PI;

const load = async () => {
  const status = skeletonFromAtlasJson(ATLAS_JSON, null);
  if (!status.skeleton) throw new Error(`atlas.json: ${status.problem}`);
  const gltf = await new GLTFLoader().parseAsync(syntheticSkeletonGlb(BONES), "");
  const prepared = prepareSkeleton(gltf.scene, status.skeleton);
  const fit = fitSkeletonToScan(
    { box: prepared.box, hipBox: prepared.hipBox, spine: prepared.spine },
    SCAN,
  );
  const placed = (label: string): Vector3 => {
    const part = prepared.parts.find((item) => item.label === label);
    if (!part) throw new Error(`no ${label}`);
    return new Box3()
      .setFromObject(part.mesh)
      .getCenter(new Vector3())
      .applyMatrix4(fit.matrix);
  };
  return { prepared, fit, placed };
};

describe("a CT skeleton GLB, placed in a body", () => {
  test("reads every bone's name and drops what atlas.json left out", async () => {
    const { prepared } = await load();
    expect(prepared.parts.map((part) => part.label).toSorted()).toEqual([
      "Fifth lumbar vertebra",
      "First thoracic vertebra",
      "Left hip bone",
      "Right hip bone",
      "Seventh thoracic vertebra",
      "Sternum",
    ]);
  });

  test("the leaning T1 to L5 axis stands within 2 degrees of vertical", async () => {
    const { fit, placed } = await load();
    expect(fit.ok).toBe(true);
    const axis = placed("First thoracic vertebra").sub(placed("Fifth lumbar vertebra"));
    expect(degrees(axis.angleTo(new Vector3(0, 0, 1)))).toBeLessThan(2);
  });

  test("the sternum is in front of the spine (the body faces -Y)", async () => {
    const { placed } = await load();
    expect(placed("Sternum").y).toBeLessThan(
      placed("Seventh thoracic vertebra").y - 0.05,
    );
  });

  test("the hip bones sit either side of the body's hip joints", async () => {
    const { placed } = await load();
    const left = placed("Left hip bone");
    const right = placed("Right hip bone");
    expect(left.x).toBeGreaterThan(0.05);
    expect(right.x).toBeLessThan(-0.05);
    expect(Math.abs((left.z + right.z) / 2 - 0.97)).toBeLessThan(0.1);
  });
});
