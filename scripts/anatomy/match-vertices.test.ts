import { describe, expect, test } from "bun:test";

import { matchVertices, type PlainMesh } from "./match-vertices";

/** An open fan with a tail: no two of its vertices can be swapped. */
const FAN = [0, 1, 2, 0, 2, 3, 0, 3, 4, 4, 3, 5];
const FAN_POINTS = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, -1, 1, 0, -1, 2, 0];

/** The same mesh with vertex i renamed to `names[i]`, and moved. */
const renamed = (mesh: PlainMesh, names: readonly number[], shift = 0): PlainMesh => {
  const points = new Array<number>(mesh.points.length);
  names.forEach((name, i) => {
    for (let k = 0; k < 3; k++) points[name * 3 + k] = mesh.points[i * 3 + k] + shift;
  });
  return { points, triangles: Array.from(mesh.triangles, (v) => names[v]) };
};

describe("matchVertices", () => {
  const fan: PlainMesh = { points: FAN_POINTS, triangles: FAN };

  test("finds each vertex again under another number, in another place", () => {
    const names = [3, 5, 0, 4, 1, 2];
    expect([...matchVertices(fan, renamed(fan, names, 7))]).toEqual(names);
  });

  test("puts twin pieces where they lie closest", () => {
    const two: PlainMesh = {
      points: [...FAN_POINTS, ...FAN_POINTS.map((v) => v + 10)],
      triangles: [...FAN, ...FAN.map((v) => v + 6)],
    };
    const names = [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5];
    expect([...matchVertices(two, renamed(two, names, 0.1))]).toEqual(names);
  });

  test("refuses a mesh whose triangles differ", () => {
    const other = { points: FAN_POINTS, triangles: [...FAN.slice(0, 9), 1, 0, 5] };
    expect(() => matchVertices(fan, other)).toThrow("No match");
    expect(() =>
      matchVertices(fan, { points: FAN_POINTS.slice(3), triangles: [] }),
    ).toThrow("different numbers");
  });
});
