import { describe, expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";

import {
  apartPickable,
  applyExplode,
  EXPLODE_SECONDS,
  explodePlan,
  explodeTarget,
  FADED_OPACITY,
  FRAME_OPACITY,
  organKeyOf,
  partFade,
  partOffset,
  restoreExplode,
  stepExplode,
  WHOLE,
} from "./explode-view";

const part = (
  at: readonly [number, number, number],
  system: string,
  group: string | null,
  parent: Group,
  size: readonly [number, number, number] = [0.08, 0.08, 0.08],
) => {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial());
  mesh.position.set(...at);
  parent.add(mesh);
  return { mesh, system: system as never, group };
};

/**
 * A small body: brain, heart, two lungs, liver, bladder, a tiny duct by the
 * liver, and a vessel tree that runs from head to foot.
 */
const body = () => {
  const root = new Group();
  const parts = [
    part([0, 0.75, 0], "nervous", "brain", root),
    part([0.02, 0.35, 0.03], "cardiovascular", "heart", root),
    part([0.09, 0.4, 0], "respiratory", "lung", root),
    part([-0.09, 0.4, 0], "respiratory", "lung", root),
    part([-0.07, 0.2, 0.02], "metabolic", "liver", root),
    part([0, -0.05, 0.03], "endocrine", "urinarybladder", root),
    part([-0.05, 0.2, 0.02], "metabolic", "liverducts", root, [0.01, 0.01, 0.01]),
    part([0, 0, 0], "cardiovascular", "bloodvasculature", root, [0.45, 1.7, 0.2]),
  ];
  return { root, parts };
};

const OUT = { apart: 1, organ: 0 } as const;
const ONE = { apart: 1, organ: 1 } as const;

describe("explodeTarget and stepExplode", () => {
  test("whole, apart, and one organ out", () => {
    expect(explodeTarget(null)).toEqual(WHOLE);
    expect(
      explodeTarget({ step: "whole", organ: ["heart"], reducedMotion: false }),
    ).toEqual(WHOLE);
    expect(explodeTarget({ step: "apart", organ: [], reducedMotion: false })).toEqual(
      OUT,
    );
    expect(
      explodeTarget({ step: "apart", organ: ["heart"], reducedMotion: false }),
    ).toEqual(ONE);
  });

  test("comes apart at a steady pace, and at once with reduced motion", () => {
    const half = stepExplode(WHOLE, OUT, EXPLODE_SECONDS / 2, false);
    expect(half.apart).toBeCloseTo(0.5, 9);
    expect(stepExplode(half, OUT, EXPLODE_SECONDS, false)).toEqual(OUT);
    expect(stepExplode(WHOLE, OUT, 0.001, true)).toEqual(OUT);
    expect(stepExplode(OUT, WHOLE, EXPLODE_SECONDS * 2, false)).toEqual(WHOLE);
  });
});

describe("explodePlan", () => {
  test("the vessel tree is the frame and stays; organs move well clear, each keeping its side", () => {
    const { root, parts } = body();
    const plan = explodePlan(root, parts);
    expect(plan.frame).toEqual([false, false, false, false, false, false, false, true]);
    expect(partOffset(plan, 7, OUT, [])).toEqual([0, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const [x, y, z] = partOffset(plan, i, OUT, []);
      expect(Math.hypot(x, y, z)).toBeGreaterThan(0.15);
    }
    // The brain stays above the bladder, which goes down; the liver (−x) keeps its side.
    const finalY = (i: number) =>
      parts[i]!.mesh.position.y + partOffset(plan, i, OUT, [])[1];
    expect(finalY(0)).toBeGreaterThan(finalY(5));
    expect(partOffset(plan, 5, OUT, [])[1]).toBeLessThan(0);
    expect(parts[4]!.mesh.position.x + partOffset(plan, 4, OUT, [])[0]).toBeLessThan(
      -0.2,
    );
  });

  test("an organ's meshes move together, and a tiny part travels with the nearest organ", () => {
    const { root, parts } = body();
    const plan = explodePlan(root, parts);
    expect(plan.ring[2]).toEqual(plan.ring[3]!);
    expect(plan.ring[6]).toEqual(plan.ring[4]!);
  });

  test("taking apart moves the meshes, and back to whole puts them exactly where they were", () => {
    const { root, parts } = body();
    const before = parts.map((p) => p.mesh.position.clone());
    const plan = explodePlan(root, parts);
    applyExplode(plan, OUT, []);
    expect(parts[5]!.mesh.position.distanceTo(before[5]!)).toBeGreaterThan(0.15);
    applyExplode(plan, WHOLE, []);
    parts.forEach((p, i) =>
      expect(p.mesh.position.toArray()).toEqual(before[i]!.toArray()),
    );
    applyExplode(plan, ONE, ["heart"]);
    restoreExplode(plan);
    parts.forEach((p, i) =>
      expect(p.mesh.position.toArray()).toEqual(before[i]!.toArray()),
    );
  });

  test("a mesh under a scaled, turned node moves by the same amount in the root's frame", () => {
    const root = new Group();
    const node = new Group();
    node.scale.setScalar(0.5);
    node.rotation.y = Math.PI / 2;
    root.add(node);
    const parts = [
      part([0.2, 0, 0], "metabolic", "liver", node),
      part([0, 0.4, 0], "respiratory", "lung", root),
      part([0, -0.3, 0], "endocrine", "urinarybladder", root),
    ];
    const plan = explodePlan(root, parts);
    root.updateMatrixWorld(true);
    const start = parts[0]!.mesh.getWorldPosition(new Vector3());
    applyExplode(plan, OUT, []);
    root.updateMatrixWorld(true);
    const moved = parts[0]!.mesh.getWorldPosition(new Vector3()).sub(start);
    const [x, y, z] = partOffset(plan, 0, OUT, []);
    expect(moved.x).toBeCloseTo(x, 6);
    expect(moved.y).toBeCloseTo(y, 6);
    expect(moved.z).toBeCloseTo(z, 6);
  });
});

describe("one organ out", () => {
  test("the tapped organ comes to the front of the chest; the rest fade, the frame most", () => {
    const { root, parts } = body();
    const plan = explodePlan(root, parts);
    const [x, y, z] = partOffset(plan, 1, ONE, ["heart"]);
    const at = parts[1]!.mesh.position.clone().add(new Vector3(x, y, z));
    expect(at.z).toBeGreaterThan(0.2);
    expect(Math.abs(at.x)).toBeLessThan(0.05);
    expect(at.y).toBeGreaterThan(0.25);
    // Everything else keeps its place on the ring.
    expect(partOffset(plan, 4, ONE, ["heart"])).toEqual(partOffset(plan, 4, OUT, []));
    expect(partFade(plan, 1, ONE, ["heart"])).toBe(1);
    expect(partFade(plan, 4, ONE, ["heart"])).toBeCloseTo(FADED_OPACITY, 9);
    expect(partFade(plan, 4, OUT, [])).toBe(1);
    expect(partFade(plan, 7, OUT, [])).toBeCloseTo(FRAME_OPACITY, 9);
    expect(partFade(plan, 7, WHOLE, [])).toBe(1);
  });

  test("while apart a tap cannot land on the frame", () => {
    const { root, parts } = body();
    const pickable = apartPickable(root, parts);
    expect(pickable).toHaveLength(7);
    expect(pickable.some((p) => p.group === "bloodvasculature")).toBe(false);
  });

  test("an organ is its HRA group, or its system where there are no groups", () => {
    expect(organKeyOf({ group: "liver", system: "digestive" })).toBe("liver");
    expect(organKeyOf({ group: null, system: "digestive" })).toBe("digestive");
  });
});
