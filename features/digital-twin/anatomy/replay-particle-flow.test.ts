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
  VectorKeyframeTrack,
} from "three";

import { disposeObject3D } from "../dispose-object";
import { createReplayParticleFlow, outwardNetwork } from "./replay-particle-flow";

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

test("a source with an origin moves its markers outwards from that organ", () => {
  const scene = new Group();
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  for (let rank = 0; rank < 180; rank++) {
    const node = new Mesh(geometry, material);
    node.name = `GlucoseParticle_${String(rank).padStart(3, "0")}`;
    node.userData = { route: "vertical", glucosePhaseIndex: rank };
    scene.add(node);
  }
  // A vertical route through the heart's origin (y ≈ 1.3 m).
  const animations = [
    new AnimationClip("GlucoseFlow", 12, [
      new VectorKeyframeTrack(
        "GlucoseParticle_000.position",
        [0, 12],
        [0.017, 0.8, 0.138, 0.017, 1.8, 0.138],
      ),
    ]),
  ];
  const flow = createReplayParticleFlow({ scene, animations }, "ldl", "diamond", "heart");
  try {
    expect(flow.mesh.name).toBe("ReplayParticles:ldl:diamond:heart");
    flow.setDensity(1);
    expect(flow.mesh.count).toBeGreaterThan(0);
    const matrix = new Matrix4();
    const distances = () =>
      Array.from({ length: flow.mesh.count }, (_, i) => {
        flow.mesh.getMatrixAt(i, matrix);
        return Math.abs(matrix.elements[13]! - 1.295);
      });
    const before = distances();
    flow.update(0.1);
    const after = distances();
    // Markers move away from the heart, apart from any wrapping back to it.
    const away = after.filter((distance, i) => distance > before[i]!).length;
    expect(away).toBeGreaterThan(0.8 * after.length);
  } finally {
    flow.dispose();
    disposeObject3D(scene);
  }
});

test("a faster source moves its markers further in the same time", () => {
  const scene = new Group();
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  for (let rank = 0; rank < 180; rank++) {
    const node = new Mesh(geometry, material);
    node.name = `GlucoseParticle_${String(rank).padStart(3, "0")}`;
    node.userData = { route: "vertical", glucosePhaseIndex: rank };
    scene.add(node);
  }
  const animations = [
    new AnimationClip("GlucoseFlow", 12, [
      new VectorKeyframeTrack(
        "GlucoseParticle_000.position",
        [0, 12],
        [0.017, 0.8, 0.138, 0.017, 1.8, 0.138],
      ),
    ]),
  ];
  const asset = { scene, animations };
  const slow = createReplayParticleFlow(asset, "ldl", "diamond", "heart");
  const fast = createReplayParticleFlow(asset, "ldl", "diamond", "heart");
  try {
    fast.setSpeed(2);
    expect(() => fast.setSpeed(0)).toThrow(RangeError);
    const matrix = new Matrix4();
    const moved = (flow: typeof slow) => {
      flow.setDensity(1);
      flow.mesh.getMatrixAt(0, matrix);
      const before = matrix.elements[13]!;
      flow.update(0.05);
      flow.mesh.getMatrixAt(0, matrix);
      return Math.abs(matrix.elements[13]! - before);
    };
    expect(moved(fast)).toBeCloseTo(2 * moved(slow), 4);
  } finally {
    slow.dispose();
    fast.dispose();
    disposeObject3D(scene);
  }
});

test("layers sharing an asset and origin build the outward network once", () => {
  const scene = new Group();
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  const nodes = Array.from({ length: 4 }, (_, rank) => {
    const node = new Mesh(geometry, material);
    node.name = `GlucoseParticle_${String(rank).padStart(3, "0")}`;
    node.userData = { route: "vertical", glucosePhaseIndex: rank };
    scene.add(node);
    return node;
  });
  const animations = [
    new AnimationClip("GlucoseFlow", 12, [
      new VectorKeyframeTrack(
        "GlucoseParticle_000.position",
        [0, 12],
        [-0.035, 0.8, 0.114, -0.035, 1.8, 0.114],
      ),
    ]),
  ];
  const asset = { scene, animations };
  try {
    const liver = outwardNetwork(asset, nodes, "liver");
    expect(liver.segments.length).toBeGreaterThan(0);
    expect(outwardNetwork(asset, nodes, "liver")).toBe(liver);
    const heart = outwardNetwork(asset, nodes, "heart");
    expect(heart).not.toBe(liver);
    // The routes do not depend on the origin, so they are read once too.
    expect(heart.routes).toBe(liver.routes);
    // Another asset builds its own.
    expect(outwardNetwork({ animations }, nodes, "liver")).not.toBe(liver);
  } finally {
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
    undefined,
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
