import { type BufferGeometry, Matrix4, Mesh, type Object3D, Vector3 } from "three";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";

/**
 * Joins Z-Anatomy's spinal nerve roots to the HRA atlas's spinal cord, level
 * by level (#1068).
 *
 * `fit_nerves.py` fits the nerves with one even scale and a shift. Z-Anatomy's
 * cord curves differently from HRA's, so at the neck and the lower chest the
 * roots stopped 1–3 cm beside HRA's cord. Each level holds six short pieces:
 * the front root, the back root and the ganglion, on each side. Here each
 * level's pieces on one side move together as one rigid block, sideways and
 * front to back only, so the root nearest the cord touches its surface at
 * that height. Nothing turns, stretches or changes height, so every level
 * stays where its vertebra is.
 *
 * Only levels along the cord move. The lumbar and sacral roots sit at their
 * exits from the spine, below where the cord ends, joined to it by the cauda
 * equina, as in the body; they and the cauda equina stay.
 */

/** Height of one slab of the cord, when finding its surface at a level (m). */
const SLAB = 0.006;
/** Pieces on one side whose centres are this close in height are one level (m). */
const LEVEL_GAP = 0.008;
/** A piece taller than this is the cauda equina, not a root (m). */
const ROOT_MAX_HEIGHT = 0.04;
/** A level never moves further than this; a larger move means something else is wrong (m). */
const MAX_MOVE = 0.05;

export type RootLevelMove = Readonly<{
  side: "left" | "right";
  /** The level's height, in the atlas root's frame (m). */
  height: number;
  pieces: number;
  /** The move, in the atlas root's frame (m); y is always 0. */
  move: Vector3;
}>;

export type RootFit = Readonly<{
  levels: readonly RootLevelMove[];
  /** Each root piece's nearest distance to the cord, before and after (m). */
  gapsBefore: readonly number[];
  gapsAfter: readonly number[];
  /** Whether each root piece lies along the cord, between its top and bottom. */
  alongCord: readonly boolean[];
}>;

const groupOf = (node: Object3D): string | null => {
  for (let at: Object3D | null = node; at; at = at.parent) {
    const key = groupKey(at.userData, at.name);
    if (key) return normaliseGroup(key);
  }
  return null;
};

const worldPoints = (mesh: Mesh): Vector3[] => {
  const position = mesh.geometry.getAttribute("position");
  const points: Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    points.push(
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
    );
  }
  return points;
};

/** The vertex lists of a geometry's connected pieces, joined by shared triangles. */
export const connectedPieces = (geometry: BufferGeometry): number[][] => {
  const count = geometry.getAttribute("position").count;
  const parent = Array.from({ length: count }, (_, i) => i);
  const find = (start: number): number => {
    let root = start;
    while (parent[root] !== root) root = parent[root];
    for (let at = start; parent[at] !== root;) {
      const next = parent[at];
      parent[at] = root;
      at = next;
    }
    return root;
  };
  const index = geometry.index;
  if (index) {
    for (let t = 0; t + 2 < index.count; t += 3) {
      const a = find(index.getX(t));
      parent[find(index.getX(t + 1))] = a;
      parent[find(index.getX(t + 2))] = a;
    }
  } else {
    for (let t = 0; t + 2 < count; t += 3) {
      parent[find(t + 1)] = find(t);
      parent[find(t + 2)] = find(t);
    }
  }
  const pieces = new Map<number, number[]>();
  for (let i = 0; i < count; i += 1) {
    const root = find(i);
    const list = pieces.get(root);
    if (list) list.push(i);
    else pieces.set(root, [i]);
  }
  return [...pieces.values()];
};

/** Cord points by slab of height, for the nearest-surface search at a level. */
const slabsOf = (cord: readonly Vector3[]) => {
  const slabs = new Map<number, Vector3[]>();
  for (const point of cord) {
    const key = Math.floor(point.y / SLAB);
    const list = slabs.get(key);
    if (list) list.push(point);
    else slabs.set(key, [point]);
  }
  /** Cord points within one slab of `y`, nearest first by distance across. */
  return (y: number): Vector3[] => {
    const key = Math.floor(y / SLAB);
    return [key - 1, key, key + 1].flatMap((k) => slabs.get(k) ?? []);
  };
};

/** The nearest distance from `point` to any of `cord`. */
export const nearestDistance = (point: Vector3, cord: readonly Vector3[]): number => {
  let best = Infinity;
  for (const other of cord) best = Math.min(best, other.distanceToSquared(point));
  return Math.sqrt(best);
};

type Piece = { vertices: number[]; centre: Vector3; top: number; bottom: number };

/**
 * Moves the root pieces of `nerves` (the SpinalNerves mesh, already in the
 * atlas) onto `cord` (the atlas's spinal cord points, in the atlas root's
 * frame). Returns the moves and the gaps, or null when there is no cord.
 */
export const fitRootsToCord = (
  nerves: Mesh,
  cord: readonly Vector3[],
  toRoot: Matrix4 = new Matrix4(),
): RootFit | null => {
  if (cord.length === 0) return null;
  nerves.updateWorldMatrix(true, false);
  const toWorld = new Matrix4().multiplyMatrices(toRoot, nerves.matrixWorld);
  const fromWorld = toWorld.clone().invert();
  const position = nerves.geometry.getAttribute("position");
  const points: Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(toWorld));
  }

  let cordTop = -Infinity;
  let cordBottom = Infinity;
  let cordX = 0;
  for (const point of cord) {
    cordTop = Math.max(cordTop, point.y);
    cordBottom = Math.min(cordBottom, point.y);
    cordX += point.x;
  }
  cordX /= cord.length;
  const near = slabsOf(cord);

  const pieces: Piece[] = connectedPieces(nerves.geometry).map((vertices) => {
    const centre = new Vector3();
    let top = -Infinity;
    let bottom = Infinity;
    for (const i of vertices) {
      centre.add(points[i]);
      top = Math.max(top, points[i].y);
      bottom = Math.min(bottom, points[i].y);
    }
    return { vertices, centre: centre.divideScalar(vertices.length), top, bottom };
  });
  const roots = pieces.filter((piece) => piece.top - piece.bottom <= ROOT_MAX_HEIGHT);

  /** The piece's point nearest the cord at its own height, and that cord point. */
  const contact = (piece: Piece) => {
    let best = Infinity;
    let from = piece.centre;
    let to = piece.centre;
    for (const i of piece.vertices) {
      const point = points[i];
      for (const other of near(point.y)) {
        const d = (other.x - point.x) ** 2 + (other.z - point.z) ** 2;
        if (d < best) {
          best = d;
          from = point;
          to = other;
        }
      }
    }
    return { distance: Math.sqrt(best), from, to };
  };

  const gap = (piece: Piece, shift: Vector3 | null) => {
    let best = Infinity;
    for (const i of piece.vertices) {
      const point = shift ? points[i].clone().add(shift) : points[i];
      best = Math.min(
        best,
        nearestDistance(point, near(point.y).length ? near(point.y) : cord),
      );
    }
    return best;
  };

  const levels: RootLevelMove[] = [];
  const moveOf = new Map<Piece, Vector3>();
  for (const side of ["left", "right"] as const) {
    const mine = roots
      .filter((piece) =>
        side === "left" ? piece.centre.x > cordX : piece.centre.x <= cordX,
      )
      .sort((a, b) => b.centre.y - a.centre.y);
    const groups: Piece[][] = [];
    for (const piece of mine) {
      const last = groups.at(-1);
      if (last && last.at(-1)!.centre.y - piece.centre.y < LEVEL_GAP) last.push(piece);
      else groups.push([piece]);
    }
    for (const group of groups) {
      const height = group.reduce((sum, piece) => sum + piece.centre.y, 0) / group.length;
      if (height < cordBottom || height > cordTop) continue;
      const touches = group.map(contact).filter((c) => Number.isFinite(c.distance));
      if (touches.length === 0) continue;
      const nearest = touches.reduce((a, b) => (b.distance < a.distance ? b : a));
      const move = new Vector3(
        nearest.to.x - nearest.from.x,
        0,
        nearest.to.z - nearest.from.z,
      );
      if (move.length() > MAX_MOVE) continue;
      for (const piece of group) moveOf.set(piece, move);
      levels.push({ side, height, pieces: group.length, move });
    }
  }

  const gapsBefore = roots.map((piece) => gap(piece, null));
  const gapsAfter = roots.map((piece) => gap(piece, moveOf.get(piece) ?? null));

  const local = new Vector3();
  for (const [piece, move] of moveOf) {
    for (const i of piece.vertices) {
      local.copy(points[i]).add(move).applyMatrix4(fromWorld);
      position.setXYZ(i, local.x, local.y, local.z);
    }
  }
  if (moveOf.size > 0) {
    position.needsUpdate = true;
    nerves.geometry.computeBoundingBox();
    nerves.geometry.computeBoundingSphere();
  }
  const alongCord = roots.map(
    (piece) => piece.centre.y >= cordBottom && piece.centre.y <= cordTop,
  );
  return { levels, gapsBefore, gapsAfter, alongCord };
};

/**
 * Finds the atlas's spinal cord and its spinal nerve roots and joins them.
 * Null when either is missing (other atlases, or no nerve file).
 */
export const joinRootsToCord = (atlas: Object3D): RootFit | null => {
  atlas.updateMatrixWorld(true);
  const toRoot = atlas.matrixWorld.clone().invert();
  const cord: Vector3[] = [];
  let roots: Mesh | null = null;
  atlas.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const group = groupOf(node);
    if (group === "spinalcord") {
      for (const point of worldPoints(node)) cord.push(point.applyMatrix4(toRoot));
    } else if (group === "spinalnerves" && !roots) {
      roots = node;
    }
  });
  return roots ? fitRootsToCord(roots, cord, toRoot) : null;
};
