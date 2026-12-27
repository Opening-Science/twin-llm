import { type PlainMesh } from "./match-vertices";

/** Side of the squares the triangles are sorted into, seen along z, in metres. */
const CELL = 0.01;

/**
 * Whether a point lies inside a closed skin: the triangles in front of it
 * (toward +z) are counted by the way they face, and inside they do not cancel.
 */
export const insideSkin = ({
  points,
  triangles,
}: PlainMesh): ((x: number, y: number, z: number) => boolean) => {
  const cells = new Map<string, number[]>();
  const cellOf = (value: number) => Math.floor(value / CELL);
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [0, 1, 2].map((k) => triangles[t + k] * 3);
    const xs = corners.map((at) => points[at]);
    const ys = corners.map((at) => points[at + 1]);
    for (let i = cellOf(Math.min(...xs)); i <= cellOf(Math.max(...xs)); i++) {
      for (let j = cellOf(Math.min(...ys)); j <= cellOf(Math.max(...ys)); j++) {
        const key = `${i},${j}`;
        const cell = cells.get(key);
        if (cell) cell.push(t);
        else cells.set(key, [t]);
      }
    }
  }
  return (x, y, z) => {
    let facing = 0;
    for (const t of cells.get(`${cellOf(x)},${cellOf(y)}`) ?? []) {
      const [a, b, c] = [0, 1, 2].map((k) => triangles[t + k] * 3);
      const bx = points[b] - points[a];
      const by = points[b + 1] - points[a + 1];
      const cx = points[c] - points[a];
      const cy = points[c + 1] - points[a + 1];
      const area = bx * cy - cx * by;
      if (area === 0) continue;
      const px = x - points[a];
      const py = y - points[a + 1];
      const u = (px * cy - cx * py) / area;
      const v = (bx * py - px * by) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const height =
        points[a + 2] +
        u * (points[b + 2] - points[a + 2]) +
        v * (points[c + 2] - points[a + 2]);
      if (height > z) facing += Math.sign(area);
    }
    return facing !== 0;
  };
};
