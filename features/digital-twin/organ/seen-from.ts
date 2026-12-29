import { type Mesh, Vector3 } from "three";

import { type OrganAnchor } from "./organ-anchors";

/**
 * Which parts of a picture the reader sees, and where to put each one's dot
 * (#1336). A brain is turned right round, so a dot fixed once would soon point
 * through one part at another behind it.
 */

/** One mesh of the picture; `id` null hides what lies behind it and gets no dot. */
export type DrawnPart = Readonly<{ id: string | null; mesh: Mesh; glass?: boolean }>;

type Place = Readonly<{ x: number; y: number; z: number }>;

/** The dots for a reader whose eye is there, in the scene's own space. */
export type SeenFrom = (eye: Place) => readonly OrganAnchor[];

/** How far the eye goes, as a share of its distance from the organ, before the dots are found again: about 5 degrees. */
const LOOK_AGAIN = 0.09;

/**
 * Whether the eye has gone far enough round `target`, or nearer to it or further
 * away, for the dots found at `before` to be out of date. The organ does not stand
 * at the scene's origin, so the distance is measured from the organ.
 */
export const hasTurned = (before: Vector3, eye: Vector3, target: Vector3): boolean =>
  before.distanceTo(eye) > LOOK_AGAIN * eye.distanceTo(target);

/** The picture is looked at in cells: this many across the longest side of all its parts. */
const CELLS = 72;
/** A part seen in fewer cells than this gets no name from there. */
const LEAST_CELLS = 4;
/** The cells around one, as steps across and up. */
const AROUND = [-1, 0, 1].flatMap((u) =>
  [-1, 0, 1].flatMap((v) => (u === 0 && v === 0 ? [] : [[u, v] as const])),
);
/**
 * Of the eight cells around a dot, at least this many show its own part or nothing
 * nearer: in a narrower gap a nearer part can cover it between two points.
 */
const LEAST_CLEAR = 4;
const NOBODY = -1;

/** What the view shows in each cell: the nearest point, and how far away it is. */
type Look = Readonly<{ front: Int32Array; depths: Float32Array }>;

/**
 * Points on every part, no further apart than a cell: its corners, and more on a
 * triangle wider than that, or what lies behind it would seem to show through.
 */
const pointsOn = (
  parts: readonly DrawnPart[],
): Readonly<{ points: Float32Array; owner: Uint8Array; cell: number }> => {
  const points: number[] = [];
  const owner: number[] = [];
  const at = new Vector3();
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  /** Where each part's own corners begin. */
  const corners = parts.map(({ mesh }, part) => {
    const first = owner.length;
    const positions = mesh.geometry.getAttribute("position");
    for (let index = 0; index < (positions?.count ?? 0); index += 1) {
      mesh.localToWorld(at.fromBufferAttribute(positions!, index));
      [at.x, at.y, at.z].forEach((value, axis) => {
        points.push(value);
        low[axis] = Math.min(low[axis]!, value);
        high[axis] = Math.max(high[axis]!, value);
      });
      owner.push(part);
    }
    return first;
  });
  const cell = Math.max(...high.map((value, axis) => value - low[axis]!)) / CELLS;
  if (cell > 0 && Number.isFinite(cell)) {
    parts.forEach(({ mesh }, part) => {
      const { index } = mesh.geometry;
      const count = index?.count ?? mesh.geometry.getAttribute("position")?.count ?? 0;
      for (let triangle = 0; triangle + 2 < count; triangle += 3) {
        const [a, b, c] = [0, 1, 2].map(
          (corner) =>
            (corners[part]! + (index?.getX(triangle + corner) ?? triangle + corner)) * 3,
        ) as [number, number, number];
        const edge = (from: number, to: number): number =>
          Math.hypot(
            points[from]! - points[to]!,
            points[from + 1]! - points[to + 1]!,
            points[from + 2]! - points[to + 2]!,
          );
        const steps = Math.ceil(Math.max(edge(a, b), edge(b, c), edge(c, a)) / cell);
        for (let i = 0; i <= steps && steps > 1; i += 1) {
          for (let j = 0; i + j <= steps; j += 1) {
            for (const axis of [0, 1, 2]) {
              points.push(
                (points[a + axis]! * i +
                  points[b + axis]! * j +
                  points[c + axis]! * (steps - i - j)) /
                  steps,
              );
            }
            owner.push(part);
          }
        }
      }
    });
  }
  return { points: Float32Array.from(points), owner: Uint8Array.from(owner), cell };
};

/**
 * Finds the dots from wherever the reader's eye is, as the camera draws it: what
 * is further away looks smaller, so a part that rises behind another from far off
 * can be hidden from near by. The nearest point in each cell of the view decides
 * whose cell it is. A part's dot is near the middle of what is seen of it, and
 * where it can be with nothing nearer and only its own part around it, so that it
 * does not sit on an edge. Glass without a name neither hides anything nor gets a dot; with
 * a name it gets one, and still hides nothing. Call it once the scene's transforms
 * are final.
 */
export const seenFrom = (drawn: readonly DrawnPart[]): SeenFrom => {
  const parts = drawn.filter(({ id, glass }) => id !== null || glass !== true);
  const { points, owner, cell } = pointsOn(parts);
  if (!(cell > 0) || !Number.isFinite(cell)) return () => [];
  const isGlass = parts.map((part) => part.glass === true);
  const anyGlass = isGlass.includes(true);
  const middle = new Vector3();
  for (let point = 0; point < points.length; point += 3) {
    middle.x += points[point]!;
    middle.y += points[point + 1]!;
    middle.z += points[point + 2]!;
  }
  middle.divideScalar(owner.length);
  let reach = 0;
  for (let point = 0; point < points.length; point += 3) {
    reach = Math.max(
      reach,
      Math.hypot(
        points[point]! - middle.x,
        points[point + 1]! - middle.y,
        points[point + 2]! - middle.z,
      ),
    );
  }

  return (eye) => {
    const ahead = new Vector3(middle.x - eye.x, middle.y - eye.y, middle.z - eye.z);
    const distance = ahead.length();
    if (!(distance > 0)) return [];
    ahead.divideScalar(distance);
    const across = new Vector3(0, 0, 1).cross(ahead);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    const up = new Vector3().crossVectors(ahead, across);
    // Of the nearest point: there the points lie furthest apart in the view.
    const nearest = Math.max(distance - reach, distance * 0.2);
    const step = cell / nearest;
    const half = Math.ceil(reach / nearest / step) + 2;
    const wide = 2 * half + 1;

    /** For each cell of the view, the nearest point of the parts that count. */
    const look = (withGlass: boolean): Look => {
      const front = new Int32Array(wide * wide).fill(NOBODY);
      const depths = new Float32Array(wide * wide).fill(Infinity);
      for (let point = 0; point < owner.length; point += 1) {
        if (!withGlass && isGlass[owner[point]!]) continue;
        const x = points[point * 3]! - eye.x;
        const y = points[point * 3 + 1]! - eye.y;
        const z = points[point * 3 + 2]! - eye.z;
        const depth = x * ahead.x + y * ahead.y + z * ahead.z;
        if (depth <= 0) continue;
        const u =
          Math.round((x * across.x + y * across.y + z * across.z) / depth / step) + half;
        const v = Math.round((x * up.x + y * up.y + z * up.z) / depth / step) + half;
        if (u < 1 || v < 1 || u >= wide - 1 || v >= wide - 1) continue;
        const key = u * wide + v;
        if (depth < depths[key]!) {
          depths[key] = depth;
          front[key] = point;
        }
      }
      return { front, depths };
    };
    const solid = look(false);
    const all = anyGlass ? look(true) : solid;

    const seen: { key: number; clear: number; whole: number }[][] = parts.map(() => []);
    [solid, ...(anyGlass ? [all] : [])].forEach(({ front, depths }, layer) => {
      front.forEach((point, key) => {
        if (point === NOBODY) return;
        const part = owner[point]!;
        // Solid parts are read without the glass before them, glass with everything.
        if (isGlass[part] !== (layer === 1)) return;
        let clear = 0;
        let whole = 0;
        for (const [u, v] of AROUND) {
          const next = key + u * wide + v;
          const beside = front[next]!;
          const own = beside !== NOBODY && owner[beside] === part;
          if (own) whole += 1;
          if (own || depths[next]! > depths[key]!) clear += 1;
        }
        if (clear < LEAST_CLEAR) return;
        seen[part]!.push({ key, clear, whole });
      });
    });

    return parts.flatMap(({ id }, part): OrganAnchor[] => {
      const own = seen[part]!;
      if (id === null || own.length < LEAST_CELLS) return [];
      const mean = (of: (key: number) => number): number =>
        own.reduce((sum, { key }) => sum + of(key), 0) / own.length;
      const u = mean((key) => Math.floor(key / wide));
      const v = mean((key) => key % wide);
      const away = (key: number): number =>
        Math.hypot(Math.floor(key / wide) - u, (key % wide) - v);
      const { key } = own.reduce((a, b) => {
        const better =
          b.clear - a.clear || b.whole - a.whole || away(a.key) - away(b.key);
        return better > 0 ? b : a;
      });
      const point = (isGlass[part] ? all : solid).front[key]! * 3;
      return [{ id, position: [points[point]!, points[point + 1]!, points[point + 2]!] }];
    });
  };
};
