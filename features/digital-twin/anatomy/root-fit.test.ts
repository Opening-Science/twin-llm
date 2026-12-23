import { describe, expect, test } from "bun:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";

import {
  connectedPieces,
  FOLLOW_FADE,
  fitRootsToCord,
  followRootMoves,
  joinRootsToCord,
} from "./root-fit";

/** A cord: rings of points 4 mm round the y axis, from `bottom` to `top`. */
const cordPoints = (bottom = 0.1, top = 0.5, radius = 0.004): Vector3[] => {
  const points: Vector3[] = [];
  for (let y = bottom; y <= top + 1e-9; y += 0.002) {
    for (let k = 0; k < 16; k += 1) {
      const a = (k / 16) * Math.PI * 2;
      points.push(new Vector3(radius * Math.cos(a), y, radius * Math.sin(a)));
    }
  }
  return points;
};

/** One mesh of thin triangles, each a short piece: [x0, x1] at height y and depth z. */
const piecesMesh = (pieces: readonly [number, number, number, number][]): Mesh => {
  const positions: number[] = [];
  for (const [x0, x1, y, z] of pieces) {
    positions.push(x0, y, z, x1, y, z, (x0 + x1) / 2, y + 0.002, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(Array.from({ length: positions.length / 3 }, (_, i) => i));
  return new Mesh(geometry);
};

const vertex = (mesh: Mesh, i: number) =>
  new Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position"), i);

describe("connectedPieces", () => {
  test("splits a mesh into the pieces its triangles join", () => {
    const mesh = piecesMesh([
      [0.01, 0.02, 0.2, 0],
      [0.05, 0.06, 0.3, 0],
    ]);
    expect(connectedPieces(mesh.geometry).map((piece) => piece.length)).toEqual([3, 3]);
  });
});

describe("fitRootsToCord", () => {
  test("moves a level's root sideways onto the cord, rigidly and at the same height", () => {
    // Left root 1.6 cm beside the cord, right root 1 cm beside it.
    const roots = piecesMesh([
      [0.02, 0.03, 0.3, 0],
      [-0.024, -0.014, 0.3, 0],
    ]);
    const before = [0, 1, 2].map((i) => vertex(roots, i));
    const fit = fitRootsToCord(roots, cordPoints(), undefined, true)!;
    expect(fit.levels.map((level) => level.side).sort()).toEqual(["left", "right"]);
    const after = [0, 1, 2].map((i) => vertex(roots, i));
    // It now touches the cord's surface, 4 mm out.
    expect(Math.min(...after.map((p) => Math.hypot(p.x, p.z)))).toBeCloseTo(0.004, 3);
    // Same height, same shape.
    after.forEach((p, i) => expect(p.y).toBeCloseTo(before[i]!.y, 9));
    expect(after[0]!.distanceTo(after[1]!)).toBeCloseTo(
      before[0]!.distanceTo(before[1]!),
      9,
    );
    expect(fit.levels.every((level) => level.move.y === 0)).toBe(true);
    expect(Math.max(...fit.gapsAfter)).toBeLessThan(0.002);
    expect(Math.min(...fit.gapsBefore)).toBeGreaterThan(0.009);
  });

  test("leaves roots below the cord's end where they are", () => {
    const roots = piecesMesh([[0.03, 0.04, 0.05, 0]]);
    const before = vertex(roots, 0);
    const fit = fitRootsToCord(roots, cordPoints(0.1, 0.5))!;
    expect(fit.levels).toEqual([]);
    expect(vertex(roots, 0)).toEqual(before);
  });

  test("no cord, no fit", () => {
    expect(fitRootsToCord(piecesMesh([[0.02, 0.03, 0.3, 0]]), [])).toBeNull();
  });
});

describe("followRootMoves", () => {
  test("a nerve leaving a root takes its move, fading to nothing 10 cm out", () => {
    const move = new Vector3(-0.01, 0, 0);
    const anchors = [{ point: new Vector3(0.03, 0.3, 0), move, block: 0 }];
    // A nerve running out from the root's end, a point every 2 cm.
    const xs = [0.03, 0.05, 0.07, 0.09, 0.11, 0.15];
    const nerve = piecesMesh(xs.map((x) => [x, x + 0.001, 0.3, 0]));
    followRootMoves(nerve, anchors);
    const shift = xs.map((x, k) => vertex(nerve, k * 3).x - x);
    expect(shift[0]).toBeCloseTo(-0.01, 4);
    for (let k = 1; k < shift.length; k += 1) {
      expect(Math.abs(shift[k]!)).toBeLessThanOrEqual(Math.abs(shift[k - 1]!) + 1e-9);
    }
    // 12 cm out, past the fade.
    expect(shift.at(-1)).toBeCloseTo(0, 7);
    expect(FOLLOW_FADE).toBe(0.1);
  });

  test("between two levels that moved differently, the move eases from one to the other", () => {
    const anchors = [
      { point: new Vector3(0.03, 0.3, 0), move: new Vector3(0, 0, 0.01), block: 0 },
      { point: new Vector3(0.03, 0.26, 0), move: new Vector3(0, 0, 0), block: 1 },
    ];
    const ys = [0.3, 0.29, 0.28, 0.27, 0.26];
    const nerve = piecesMesh(ys.map((y) => [0.03, 0.031, y, 0]));
    followRootMoves(nerve, anchors);
    const z = ys.map((_, k) => vertex(nerve, k * 3).z);
    expect(z[0]).toBeGreaterThan(0.008);
    expect(z.at(-1)).toBeLessThan(0.002);
    for (let k = 1; k < z.length; k += 1)
      expect(z[k]!).toBeLessThanOrEqual(z[k - 1]! + 1e-9);
  });

  test("nothing moved, nothing follows", () => {
    const nerve = piecesMesh([[0.03, 0.04, 0.3, 0]]);
    expect(followRootMoves(nerve, [])).toBe(0);
  });
});

describe("joinRootsToCord", () => {
  const cordMesh = () => {
    const geometry = new BufferGeometry().setFromPoints(cordPoints());
    const mesh = new Mesh(geometry);
    mesh.userData = { anatomical_structure_of: "#VHFSpinalCord" };
    return mesh;
  };

  test("finds the atlas's cord, roots and the nerves beyond them, and joins them", () => {
    const atlas = new Group();
    const roots = piecesMesh([[0.02, 0.03, 0.3, 0]]);
    roots.userData = { anatomical_structure_of: "#VHFSpinalNerves" };
    const intercostal = piecesMesh([[0.03, 0.08, 0.3, 0]]);
    intercostal.userData = { anatomical_structure_of: "#VHFIntercostalNerves" };
    atlas.add(cordMesh(), roots, intercostal);
    const fit = joinRootsToCord(atlas)!;
    expect(fit.levels).toHaveLength(1);
    // The intercostal nerve's inner end followed the root inwards.
    expect(vertex(intercostal, 0).x).toBeLessThan(0.03 - 0.008);
  });

  test("an atlas without nerve roots is left as it is", () => {
    const atlas = new Group();
    atlas.add(cordMesh());
    expect(joinRootsToCord(atlas)).toBeNull();
  });
});
