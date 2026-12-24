import { describe, expect, test } from "bun:test";
import {
  Bone,
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from "three";

import { prepareSkinnedBounds } from "./skinned-bounds";

/** A one-bone mesh whose bone lifts it 1 m, under a Group (the scan's bone root is one too). */
const liftedScan = () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([0, 0, 0, 0.5, 0, 0, 0, 0, 0.5], 3),
  );
  geometry.setAttribute(
    "skinIndex",
    new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4),
  );
  geometry.setAttribute(
    "skinWeight",
    new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
  );
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  const bone = new Bone();
  const rig = new Group();
  rig.add(bone);
  const root = new Group();
  root.add(rig, mesh);
  mesh.bind(new Skeleton([bone]));
  bone.position.set(0, 0, 1);
  return { root, mesh };
};

describe("prepareSkinnedBounds: a skinned scan's box before its first render", () => {
  test("without it the box is worked out from unfilled bone matrices", () => {
    const { mesh } = liftedScan();
    mesh.computeBoundingBox();
    expect(mesh.boundingBox?.max.z ?? 0).toBeLessThan(0.9);
  });

  test("with it the box and sphere follow the posed bones", () => {
    const { root, mesh } = liftedScan();
    mesh.computeBoundingBox();
    expect(prepareSkinnedBounds(root)).toBe(1);
    expect(mesh.boundingBox?.min.z).toBeCloseTo(1);
    expect(mesh.boundingBox?.max.z).toBeCloseTo(1.5);
    expect(mesh.boundingSphere?.center.z ?? 0).toBeGreaterThan(1);
    expect(new Box3().setFromObject(root).max.z).toBeCloseTo(1.5);
  });

  test("a scan without bones is left as it is", () => {
    const root = new Group();
    root.add(new Mesh(new BufferGeometry(), new MeshStandardMaterial()));
    expect(prepareSkinnedBounds(root)).toBe(0);
  });
});
