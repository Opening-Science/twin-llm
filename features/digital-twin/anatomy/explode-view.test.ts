import { describe, expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";

import {
  applyExplode,
  EXPLODE_SECONDS,
  explodePlan,
  explodeTarget,
  FADED_OPACITY,
  LIFT_M,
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
  parent?: Group,
) => {
  const mesh = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), new MeshBasicMaterial());
  mesh.position.set(...at);
  parent?.add(mesh);
  return { mesh, system: system as never, group };
};

/** A chest (heart, two lungs), a belly (liver) and a spine, in one root. */
const body = () => {
  const root = new Group();
  const parts = [
    part([0.01, 0.3, 0.03], "cardiovascular", "heart", root),
    part([0.08, 0.32, 0], "respiratory", "lung", root),
    part([-0.08, 0.32, 0], "respiratory", "lung", root),
    part([0.05, 0.1, 0.03], "digestive", "liver", root),
    part([0, 0.2, -0.06], "musculoskeletal", "vertebrae", root),
  ];
  return { root, parts };
};

describe("explodeTarget and stepExplode", () => {
  test("whole, apart, and one organ out", () => {
    expect(explodeTarget(null)).toEqual(WHOLE);
    expect(
      explodeTarget({ step: "whole", organ: ["heart"], reducedMotion: false }),
    ).toEqual(WHOLE);
    expect(explodeTarget({ step: "apart", organ: [], reducedMotion: false })).toEqual({
      apart: 1,
      organ: 0,
    });
    expect(
      explodeTarget({ step: "apart", organ: ["heart"], reducedMotion: false }),
    ).toEqual({
      apart: 1,
      organ: 1,
    });
  });

  test("comes apart at a steady pace, and at once with reduced motion", () => {
    const target = { apart: 1, organ: 0 };
    const half = stepExplode(WHOLE, target, EXPLODE_SECONDS / 2, false);
    expect(half.apart).toBeCloseTo(0.5, 9);
    expect(stepExplode(half, target, EXPLODE_SECONDS, false)).toEqual(target);
    expect(stepExplode(WHOLE, target, 0.001, true)).toEqual(target);
    expect(stepExplode(target, WHOLE, EXPLODE_SECONDS * 2, false)).toEqual(WHOLE);
  });
});

describe("explodePlan", () => {
  test("an organ's meshes move together; each system as one block, bones included", () => {
    const { root, parts } = body();
    const plan = explodePlan(root, parts);
    expect(plan.organs).toEqual(["heart", "lung", "lung", "liver", "vertebrae"]);
    // Both lungs are one organ in one system: the same vectors.
    expect(plan.bySystem[1]).toEqual(plan.bySystem[2]!);
    expect(plan.byOrgan[1]).toEqual(plan.byOrgan[2]!);
    // The bones are a system of their own and move too.
    expect(plan.bySystem[4]!.distance).toBeGreaterThan(0);
    expect(plan.bySystem[4]).not.toEqual(plan.bySystem[0]!);
  });

  test("taking apart moves the meshes, and back to whole puts them exactly where they were", () => {
    const { root, parts } = body();
    const before = parts.map((p) => p.mesh.position.clone());
    const plan = explodePlan(root, parts);
    applyExplode(plan, { apart: 1, organ: 0 }, []);
    expect(parts[3]!.mesh.position.distanceTo(before[3]!)).toBeGreaterThan(0.02);
    // The belly goes down, away from the chest.
    expect(parts[3]!.mesh.position.y).toBeLessThan(before[3]!.y);
    applyExplode(plan, WHOLE, []);
    parts.forEach((p, i) =>
      expect(p.mesh.position.toArray()).toEqual(before[i]!.toArray()),
    );
    applyExplode(plan, { apart: 1, organ: 1 }, ["heart"]);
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
      part([0.2, 0, 0], "digestive", "liver", node),
      part([0, 0.4, 0], "respiratory", "lung", root),
    ];
    const plan = explodePlan(root, parts);
    root.updateMatrixWorld(true);
    const start = parts[0]!.mesh.getWorldPosition(new Vector3());
    applyExplode(plan, { apart: 1, organ: 0 }, []);
    root.updateMatrixWorld(true);
    const moved = parts[0]!.mesh.getWorldPosition(new Vector3()).sub(start);
    const [x, y, z] = partOffset(plan, 0, { apart: 1, organ: 0 }, []);
    expect(moved.x).toBeCloseTo(x, 6);
    expect(moved.y).toBeCloseTo(y, 6);
    expect(moved.z).toBeCloseTo(z, 6);
  });
});

describe("one organ out", () => {
  test("the picked organ comes forward, its own system spreads, the rest fade", () => {
    const { root, parts } = body();
    const plan = explodePlan(root, parts);
    const out = { apart: 1, organ: 1 };
    const apartOnly = partOffset(plan, 1, { apart: 1, organ: 0 }, []);
    const lung = partOffset(plan, 1, out, ["lung"]);
    // The lung comes forward by the lift, on top of its organ spread.
    const within = plan.byOrgan[1]!;
    expect(lung[2]).toBeCloseTo(
      apartOnly[2] + within.direction[2] * within.distance + LIFT_M,
      9,
    );
    // The liver, in another system, only keeps its system's move.
    expect(partOffset(plan, 3, out, ["lung"])).toEqual(
      partOffset(plan, 3, { apart: 1, organ: 0 }, []),
    );
    expect(partFade(plan, 1, out, ["lung"])).toBe(1);
    expect(partFade(plan, 3, out, ["lung"])).toBeCloseTo(FADED_OPACITY, 9);
    expect(partFade(plan, 3, { apart: 1, organ: 0 }, [])).toBe(1);
  });

  test("an organ is its HRA group, or its system where there are no groups", () => {
    expect(organKeyOf({ group: "liver", system: "digestive" })).toBe("liver");
    expect(organKeyOf({ group: null, system: "digestive" })).toBe("digestive");
  });
});
