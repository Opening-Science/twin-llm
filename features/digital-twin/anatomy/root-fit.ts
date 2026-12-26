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
 * The nerves beyond the roots (the plexus and intercostal nerves) were joined
 * to them, so they follow (`followRootMoves`): each of their points takes the
 * move of the roots nearest it, fading to nothing 10 cm away. They bend a
 * little and stay joined; nothing is redrawn.
 *
 * Only levels along the cord move onto it. The lumbar and sacral roots sit at
 * their exits from the spine, below where the cord ends, joined to it by the
 * cauda equina, as in the body; they and the cauda equina only follow the
 * levels above them, fading out, so the plexus between them is not torn.
 */

/** Height of one slab of the cord, when finding its surface at a level (m). */
const SLAB = 0.006;
/** Pieces on one side whose centres are this close in height are one level (m). */
const LEVEL_GAP = 0.008;
/** A piece taller than this is the cauda equina, not a root (m). */
const ROOT_MAX_HEIGHT = 0.04;
/** The nerves beyond the roots follow their move, fading out over this distance (m). */
export const FOLLOW_FADE = 0.1;
/** How far one level's move reaches into its neighbours' (m): a Gaussian's width. */
export const FOLLOW_SPREAD = 0.035;
/**
 * The share of that width left right at a root. Smaller keeps a nerve more
 * exactly on its root but bends the plexus more sharply where neighbouring
 * roots moved differently; 0.3 holds both to about 2 mm (docs/anatomy.md).
 */
const WIDTH_AT_ROOT = 0.3;
/** The distal nerve groups that follow the roots; the vagus does not reach them. */
const FOLLOWING_GROUPS = [
  "brachialplexus",
  "intercostalnerves",
  "lumbarplexus",
  "sacralplexus",
];
/** The cord is searched through at most about this many of its points. */
const CORD_POINTS = 12_000;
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
  /** Each root piece's nearest distance to the cord, before and after (m); empty unless measured. */
  gapsBefore: readonly number[];
  gapsAfter: readonly number[];
  /** Whether each root piece lies along the cord, between its top and bottom. */
  alongCord: readonly boolean[];
  /** Points of the root pieces that moved, where they were, with their move. */
  anchors: readonly RootAnchor[];
  /** The vertices of `nerves` that moved with a level; the rest may follow. */
  moved: ReadonlySet<number>;
}>;

/** A moved root piece's point, its move, and which block (level and side) it moved with. */
export type RootAnchor = Readonly<{ point: Vector3; move: Vector3; block: number }>;

const smoothstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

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
  measure = false,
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
    const raw: { group: Piece[]; height: number; move: Vector3 }[] = [];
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
      raw.push({ group, height, move });
    }
    for (const { group, height, move } of raw) {
      for (const piece of group) moveOf.set(piece, move);
      levels.push({ side, height, pieces: group.length, move });
    }
  }

  const gapsBefore = measure ? roots.map((piece) => gap(piece, null)) : [];
  const gapsAfter = measure
    ? roots.map((piece) => gap(piece, moveOf.get(piece) ?? null))
    : [];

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
  const blocks = new Map<Vector3, number>();
  const anchors: RootAnchor[] = [];
  const moved = new Set<number>();
  for (const [piece, move] of moveOf) {
    const block = blocks.get(move) ?? blocks.set(move, blocks.size).get(move)!;
    piece.vertices.forEach((i, k) => {
      moved.add(i);
      if (k % 2 === 0) anchors.push({ point: points[i], move, block });
    });
  }
  return { levels, gapsBefore, gapsAfter, alongCord, anchors, moved };
};

/**
 * Moves each vertex of `mesh` by the roots' moves near it: each block's move
 * (one level on one side, or one root that stayed) weighted by a Gaussian of
 * how much further that block is than the nearest one, `spread` wide, so a
 * point at a root mostly takes that root's move and neighbouring levels blend
 * smoothly; then times a weight that fades from 1 at the nearest root to 0 at
 * `fade`. Points further than `fade` from every root
 * stay. Returns the largest move given (m).
 */
export const followRootMoves = (
  mesh: Mesh,
  anchors: readonly RootAnchor[],
  toRoot: Matrix4 = new Matrix4(),
  fade = FOLLOW_FADE,
  spread = FOLLOW_SPREAD,
  skip: ReadonlySet<number> = new Set(),
): number => {
  if (anchors.length === 0 || anchors.every((a) => a.move.lengthSq() === 0)) return 0;
  const cell = fade / 2;
  const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const grid = new Map<string, RootAnchor[]>();
  for (const anchor of anchors) {
    const key = keyOf(
      Math.floor(anchor.point.x / cell),
      Math.floor(anchor.point.y / cell),
      Math.floor(anchor.point.z / cell),
    );
    const list = grid.get(key);
    if (list) list.push(anchor);
    else grid.set(key, [anchor]);
  }
  mesh.updateWorldMatrix(true, false);
  const toWorld = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  const fromWorld = toWorld.clone().invert();
  const position = mesh.geometry.getAttribute("position");
  const point = new Vector3();
  const sum = new Vector3();
  let largest = 0;
  let moved = false;
  for (let i = 0; i < position.count; i += 1) {
    if (skip.has(i)) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(toWorld);
    const cx = Math.floor(point.x / cell);
    const cy = Math.floor(point.y / cell);
    const cz = Math.floor(point.z / cell);
    let nearest = Infinity;
    // Each block's nearest distance to this point.
    const blockDistance = new Map<number, number>();
    const blockMove = new Map<number, Vector3>();
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          for (const anchor of grid.get(keyOf(cx + dx, cy + dy, cz + dz)) ?? []) {
            const d2 = anchor.point.distanceToSquared(point);
            if (d2 >= fade * fade) continue;
            nearest = Math.min(nearest, d2);
            if (d2 < (blockDistance.get(anchor.block) ?? Infinity)) {
              blockDistance.set(anchor.block, d2);
              blockMove.set(anchor.block, anchor.move);
            }
          }
        }
      }
    }
    // Blocks weigh by a Gaussian of their distance beyond the nearest one, so
    // the nearest block always counts fully. The Gaussian narrows towards a
    // root, so where a nerve leaves a root it takes nearly that root's move
    // and stays joined; further out the neighbours ease in.
    let total = 0;
    sum.set(0, 0, 0);
    const near = Math.sqrt(nearest);
    const width =
      spread * (WIDTH_AT_ROOT + (1 - WIDTH_AT_ROOT) * smoothstep(near / spread));
    for (const [block, d2] of blockDistance) {
      const beyond = Math.sqrt(d2) - near;
      const w = Math.exp(-(beyond * beyond) / (2 * width * width));
      total += w;
      sum.addScaledVector(blockMove.get(block)!, w);
    }
    if (total === 0) continue;
    const weight = 1 - smoothstep(Math.sqrt(nearest) / fade);
    sum.multiplyScalar(weight / total);
    if (sum.lengthSq() === 0) continue;
    largest = Math.max(largest, sum.length());
    point.add(sum).applyMatrix4(fromWorld);
    position.setXYZ(i, point.x, point.y, point.z);
    moved = true;
  }
  if (moved) {
    position.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }
  return largest;
};

/**
 * Finds the atlas's spinal cord and its spinal nerve roots and joins them.
 * Null when either is missing (other atlases, or no nerve file).
 */
export const joinRootsToCord = (atlas: Object3D, measure = false): RootFit | null => {
  atlas.updateMatrixWorld(true);
  const toRoot = atlas.matrixWorld.clone().invert();
  const cord: Vector3[] = [];
  let roots: Mesh | null = null;
  const following: Mesh[] = [];
  atlas.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const group = groupOf(node);
    if (group === "spinalcord") {
      for (const point of worldPoints(node)) cord.push(point.applyMatrix4(toRoot));
    } else if (group === "spinalnerves" && !roots) {
      roots = node;
    } else if (group && FOLLOWING_GROUPS.includes(group)) {
      following.push(node);
    }
  });
  if (!roots) return null;
  // HRA female's cord has about 75,000 points; a few millimetres apart is plenty.
  const step = Math.max(1, Math.floor(cord.length / CORD_POINTS));
  const fit = fitRootsToCord(
    roots,
    cord.filter((_, i) => i % step === 0),
    toRoot,
    measure,
  );
  if (fit) {
    for (const mesh of following) followRootMoves(mesh, fit.anchors, toRoot);
    // The roots below the cord and the cauda equina follow too, so the plexus
    // they join is not pulled apart where the moving levels end.
    followRootMoves(roots, fit.anchors, toRoot, FOLLOW_FADE, FOLLOW_SPREAD, fit.moved);
  }
  return fit;
};
