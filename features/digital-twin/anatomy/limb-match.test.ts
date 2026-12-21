import { describe, expect, test } from "bun:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";

import { applyTurn, matchLimbs, nearestGrid, searchTurn, type Turn } from "./limb-match";

const turn = (pivot: Vector3, degrees: Vector3): Turn => ({ pivot, degrees });

describe("nearestGrid", () => {
  test("gives the distance to the nearest point, up to 6 cm", () => {
    const near = nearestGrid([new Vector3(0, 0, 0), new Vector3(0.1, 0, 0)]);
    expect(near(new Vector3(0.02, 0, 0))).toBeCloseTo(0.02, 4);
    expect(near(new Vector3(0.09, 0.01, 0))).toBeCloseTo(Math.hypot(0.01, 0.01), 4);
    expect(near(new Vector3(0, 0.5, 0))).toBeCloseTo(0.06, 6);
  });
});

describe("applyTurn", () => {
  const pivot = new Vector3(0, 1, 0);
  test("leaves a point with no weight where it was", () => {
    const point = new Vector3(1, 0, 0);
    expect(applyTurn(point, turn(pivot, new Vector3(0, 0, 90)), 0)).toEqual(
      new Vector3(1, 0, 0),
    );
  });
  test("turns about the pivot by the weighted angle and keeps the distance", () => {
    const whole = applyTurn(new Vector3(0, 0, 0), turn(pivot, new Vector3(0, 0, 90)), 1);
    expect(whole.x).toBeCloseTo(1, 6);
    expect(whole.y).toBeCloseTo(1, 6);
    const half = applyTurn(new Vector3(0, 0, 0), turn(pivot, new Vector3(0, 0, 90)), 0.5);
    expect(half.distanceTo(pivot)).toBeCloseTo(1, 6);
    expect(half.x).toBeCloseTo(Math.SQRT1_2, 6);
  });
});

describe("searchTurn", () => {
  const pivot = new Vector3(0, 1, 0);
  // A limb with a branch to one side and one to the front, so every turn shows.
  const limb = Array.from(
    { length: 160 },
    (_, i) => new Vector3(0, 1 - 0.005 * i, 0),
  ).concat(
    Array.from({ length: 30 }, (_, i) => new Vector3(0.005 * i, 0.5, 0)),
    Array.from({ length: 30 }, (_, i) => new Vector3(0, 0.3, 0.005 * i)),
  );
  const target = (degrees: Vector3) =>
    limb.map((p) => applyTurn(p.clone(), turn(pivot, degrees), 1));
  const scoreAgainst = (points: Vector3[]) => {
    const near = nearestGrid(points);
    return (trial: Turn) =>
      limb.reduce((sum, p) => sum + near(applyTurn(p.clone(), trial, 1)), 0) /
      limb.length;
  };

  test("finds the turn that brings a limb onto another", () => {
    const found = searchTurn(pivot, scoreAgainst(target(new Vector3(8, -6, 3))));
    expect(found.degrees.toArray()).toEqual([8, -6, 3]);
    const twist = searchTurn(pivot, scoreAgainst(target(new Vector3(0, 20, 0))));
    expect(twist.degrees.toArray()).toEqual([0, 20, 0]);
  });

  test("leaves out the components it is not given", () => {
    const found = searchTurn(pivot, scoreAgainst(target(new Vector3(10, 0, 0))), ["z"]);
    expect(found.degrees.x).toBe(0);
    expect(found.degrees.y).toBe(0);
  });
});

describe("matchLimbs", () => {
  test("moves nothing on an atlas without the landmarks it needs", () => {
    const geometry = new BufferGeometry()
      .setAttribute(
        "position",
        new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
      )
      .setAttribute("_structure", new Float32BufferAttribute([0, 0, 0], 1));
    const vessels = new Mesh(geometry);
    const atlas = new Group();
    atlas.add(vessels);
    const before = [...geometry.getAttribute("position").array];
    expect(matchLimbs(atlas, vessels, ["left axillary vein"])).toBeNull();
    expect([...geometry.getAttribute("position").array]).toEqual(before);
  });
});
