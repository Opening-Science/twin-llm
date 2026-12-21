import { expect, test } from "bun:test";
import {
  AnimationClip,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
  SphereGeometry,
  Vector3,
} from "three";

import { disposeObject3D } from "../dispose-object";
import { createReplayParticleFlow } from "./replay-particle-flow";

test("three marker styles share paths but manage independent density, animation and geometry", () => {
  const scene = new Group();
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  for (let rank = 0; rank < 180; rank++) {
    const node = new Mesh(geometry, material);
    node.name = `GlucoseParticle_${String(rank).padStart(3, "0")}`;
    scene.add(node);
  }
  const animations = [
    new AnimationClip("GlucoseFlow", 12, [
      new NumberKeyframeTrack("GlucoseParticle_000.position[x]", [0, 12], [0, 12]),
    ]),
  ];
  const asset = { scene, animations };
  const glucose = createReplayParticleFlow(asset, "glucose", "authored");
  const ldl = createReplayParticleFlow(asset, "ldl", "diamond");
  const crp = createReplayParticleFlow(asset, "crp", "pentagonal-cluster");
  try {
    glucose.setDensity(0.25);
    ldl.setDensity(0.5);
    crp.setDensity(0.75);
    expect([glucose.mesh.count, ldl.mesh.count, crp.mesh.count]).toEqual([45, 90, 135]);
    expect(ldl.mesh.geometry.type).toBe("OctahedronGeometry");
    expect(crp.mesh.geometry.attributes.position!.count).toBe(5 * 9 * 7);
    expect(glucose.mesh.geometry).not.toBe(geometry);
    expect(glucose.mesh.material.transparent).toBe(true);

    const matrix = new Matrix4();
    ldl.mesh.getMatrixAt(0, matrix);
    const initialX = matrix.elements[12]!;
    expect(initialX).toBeGreaterThan(0);
    ldl.update(1);
    ldl.mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBeCloseTo(initialX + 1);
    glucose.mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBe(0);
    expect(scene.children[0]!.position.x).toBe(0);
  } finally {
    glucose.dispose();
    ldl.dispose();
    crp.dispose();
    disposeObject3D(scene);
  }
});

test("a fitted body's warp moves each marker's position but keeps its authored size", () => {
  const scene = new Group();
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  for (let rank = 0; rank < 180; rank++) {
    const node = new Mesh(geometry, material);
    node.name = `GlucoseParticle_${String(rank).padStart(3, "0")}`;
    node.position.set(rank * 0.01, 1 - rank * 0.005, 0);
    node.scale.setScalar(0.5);
    scene.add(node);
  }
  const asset = { scene, animations: [new AnimationClip("GlucoseFlow", 12, [])] };
  const plain = createReplayParticleFlow(asset, "glucose", "authored");
  const warped = createReplayParticleFlow(
    asset,
    "glucose",
    "authored",
    (point) => void point.setX(point.x + point.y * 0.2),
  );
  try {
    plain.setDensity(1);
    warped.setDensity(1);
    const before = new Matrix4();
    const after = new Matrix4();
    for (let i = 0; i < plain.mesh.count; i++) {
      plain.mesh.getMatrixAt(i, before);
      warped.mesh.getMatrixAt(i, after);
      const from = new Vector3().setFromMatrixPosition(before);
      const to = from.clone().setX(from.x + from.y * 0.2);
      // Instance matrices are stored in single precision.
      expect(new Vector3().setFromMatrixPosition(after).distanceTo(to)).toBeLessThan(
        1e-6,
      );
      expect(after.getMaxScaleOnAxis()).toBeCloseTo(before.getMaxScaleOnAxis());
    }
  } finally {
    plain.dispose();
    warped.dispose();
    disposeObject3D(scene);
  }
});
