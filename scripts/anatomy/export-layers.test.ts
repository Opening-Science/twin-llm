import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Box3, Mesh, type Object3D, Vector3 } from "three";

import { ATLASES } from "../../packages/anatomy/manifest";
import { S0859_PIN } from "../../packages/anatomy/skeletons";
import { parse } from "./bake-fitted-vessels";
import {
  type Bone,
  femaleBones,
  fromMaleDonor,
  heartPartOf,
  LEG_SHIFT,
  limbShift,
  MAX_THINNING_M,
  SHOULDER_SHIFT,
  splitHeart,
  writeSkeleton,
} from "./export-layers";

/** The pinned files, when `bun run anatomy:fetch` has installed them here. */
const DIR = process.env.ANATOMY_DATA_DIR ?? join(import.meta.dir, "../../data/anatomy");
const HRA_F = join(DIR, ATLASES["hra-f"].fileName);
const BODYPARTS3D = join(DIR, ATLASES.bodyparts3d.fileName);
const S0859 = join(DIR, S0859_PIN.fileName);
const installed = [HRA_F, BODYPARTS3D, S0859].every(existsSync);
const bytesOf = (path: string) => new Uint8Array(readFileSync(path));

const meshesOf = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (node instanceof Mesh) out.push(node);
  });
  return out;
};
const trianglesOf = (mesh: Mesh) => (mesh.geometry.index?.count ?? 0) / 3;

/** Every triangle's corners in world space, as one sortable line each. */
const cornerLines = (mesh: Mesh, keep: (triangle: number) => boolean = () => true) => {
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.index;
  const lines: string[] = [];
  const point = new Vector3();
  for (let t = 0; index && t < index.count; t += 3) {
    if (!keep(t)) continue;
    const corners = [0, 1, 2].map((k) =>
      point
        .fromBufferAttribute(position, index.getX(t + k))
        .applyMatrix4(mesh.matrixWorld)
        .toArray()
        .map((value) => value.toFixed(6))
        .join(","),
    );
    lines.push(corners.sort().join(" "));
  }
  return lines;
};

test("a cardiovascular part goes to the heart, its own vessels or the other vessels", () => {
  expect(heartPartOf("FMA:7247", "anything")).toBe("heart");
  expect(heartPartOf("FMA:0", "trunk of left coronary artery")).toBe("coronary vessels");
  expect(heartPartOf("FMA:0", "great cardiac vein")).toBe("coronary vessels");
  expect(heartPartOf("FMA:0", "ascending aorta")).toBe("blood vessels");
  expect(heartPartOf("FMA:0", "superior vena cava")).toBe("blood vessels");
});

test("the male donor gives only the bones no female source has", () => {
  for (const name of ["mandible", "left clavicle", "right first rib", "left femur"])
    expect(fromMaleDonor(name)).toBe(true);
  for (const name of [
    "",
    "atlas",
    "axis",
    "first thoracic vertebra",
    "sacrum",
    "left hip",
    "right second rib",
    "left twelfth rib",
  ])
    expect(fromMaleDonor(name)).toBe(false);
});

describe.skipIf(!installed)("from the pinned files", () => {
  let bones: readonly Bone[] = [];
  beforeAll(async () => {
    bones = await femaleBones(bytesOf(HRA_F), bytesOf(BODYPARTS3D), bytesOf(S0859));
  }, 120_000);

  test("the heart and the vessels are the source's own triangles, none lost or moved", async () => {
    const isVessel = (mesh: Mesh) => mesh.userData.system === "cardiovascular";
    const whole = meshesOf(await parse(bytesOf(BODYPARTS3D))).find(isVessel);
    const split = meshesOf(await parse(await splitHeart(bytesOf(BODYPARTS3D))));
    expect(split.map((mesh) => [mesh.userData.name, mesh.userData.parts])).toEqual([
      ["heart", 22],
      ["coronary vessels", 104],
      ["blood vessels", 628],
    ]);
    const before = cornerLines(whole!).sort();
    const after = split.flatMap((mesh) => cornerLines(mesh)).sort();
    expect(after.length).toBe(before.length);
    expect(after.every((line, i) => line === before[i])).toBe(true);
  }, 120_000);

  test("the female skeleton has every bone once, each with its source", () => {
    const from = (source: string) => bones.filter((bone) => bone.source === source);
    const names = (source: string) => from(source).map((bone) => bone.name);
    expect(names("HRA female").sort()).toEqual(["intervertebral discs", "spine"]);
    // Ribs 2 to 12 on both sides, cartilages, sternum, sacrum and both hip bones.
    expect(names("open-anatomy s0859")).toHaveLength(27);
    const all = bones.map((bone) => bone.name);
    expect(all.filter((name) => / rib$/.test(name))).toHaveLength(24);
    expect(all.filter((name) => name === "hyoid bone")).toHaveLength(1);
    for (const bone of ["mandible", "left clavicle", "right scapula", "left femur"])
      expect(all.filter((name) => name === bone)).toHaveLength(1);
  });

  test("the bones of different donors meet at the joints", () => {
    const points = (name: string) =>
      bones
        .filter((bone) => bone.name === name)
        .flatMap(({ geometry }) => {
          const position = geometry.getAttribute("position");
          return Array.from({ length: position.count }, (_, i) =>
            new Vector3().fromBufferAttribute(position, i),
          );
        });
    /** The distance (mm) between the nearest two vertices of two bones. */
    const gap = (one: string, other: string) => {
      const [a, b] = [points(one), points(other)];
      const near = new Box3().setFromPoints(a).expandByScalar(0.01);
      const back = new Box3().setFromPoints(b).expandByScalar(0.01);
      const close = b.filter((point) => near.containsPoint(point));
      let best = Infinity;
      for (const p of a)
        if (back.containsPoint(p))
          for (const q of close) best = Math.min(best, p.distanceToSquared(q));
      return Math.sqrt(best) * 1000;
    };
    for (const side of ["left", "right"]) {
      expect(gap(`${side} femur`, `${side} hip bone`)).toBeLessThan(2);
      expect(gap(`${side} clavicle`, "sternum")).toBeLessThan(2);
    }
    expect(gap("occipital bone", "spine")).toBeLessThan(6);
    expect(gap("sacrum", "intervertebral discs")).toBeLessThan(6);
  }, 60_000);

  test("the limbs move whole: every arm bone alike, every leg bone by its side", () => {
    expect(limbShift("left clavicle", 0.07)).toEqual(SHOULDER_SHIFT);
    expect(limbShift("right scaphoid", -0.28)).toEqual(SHOULDER_SHIFT);
    expect(limbShift("left femur", 0.1)).toEqual(LEG_SHIFT.left);
    expect(limbShift("navicular bone of right foot", -0.13)).toEqual(LEG_SHIFT.right);
    const still = bones.filter(
      (bone) =>
        bone.source === "BodyParts3D" &&
        limbShift(bone.name, 0).every((value) => value === 0),
    );
    // The head, the hyoid and the first ribs, and nothing else.
    expect(
      still.every(({ geometry }) => {
        geometry.computeBoundingBox();
        return (geometry.boundingBox?.min.y ?? 0) > 0.5;
      }),
    ).toBe(true);
    expect(bones.length - still.length).toBe(128 + 29);
  });

  test("the file holds the same bones in place, thinned within the limit, and is the same twice", async () => {
    const { glb, thinnedM } = await writeSkeleton(bones);
    expect(Buffer.from((await writeSkeleton(bones)).glb).equals(Buffer.from(glb))).toBe(
      true,
    );
    expect(thinnedM).toBeLessThanOrEqual(MAX_THINNING_M);
    const written = meshesOf(await parse(glb));
    expect(written.map((mesh) => mesh.userData.name)).toEqual(
      bones.map((bone) => bone.name),
    );
    for (const [i, mesh] of written.entries()) {
      const bone = bones[i]!;
      const before = new Box3().setFromBufferAttribute(
        bone.geometry.getAttribute("position") as never,
      );
      const after = new Box3().setFromObject(mesh);
      expect(after.min.distanceTo(before.min)).toBeLessThan(0.001);
      expect(after.max.distanceTo(before.max)).toBeLessThan(0.001);
      expect(trianglesOf(mesh)).toBeGreaterThan(0);
      expect(mesh.userData.licence).toBe("CC BY 4.0");
      expect(mesh.userData.donor).toBe(bone.source === "BodyParts3D" ? "male" : "female");
    }
  }, 120_000);
});
