import { BufferAttribute, type BufferGeometry } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * The CT reference view's look (#s0859 option a): the tissue colours and
 * finish of the refined Blender look (`refine.py` beside the private s0859
 * renders), and the CT slice steps smoothed with volume kept. The numbers
 * are refine.py's; the view reads them as display (sRGB) colours, which comes
 * closest to how Blender's view transform shows them.
 */
export type CtTissue = Readonly<{
  key: string;
  rgb: readonly [number, number, number];
  roughness: number;
  /** Blender's coat weight: a wet sheen on the organs. */
  clearcoat: number;
}>;

const tissue = (
  key: string,
  rgb: readonly [number, number, number],
  roughness: number,
  clearcoat = 0,
): CtTissue => ({ key, rgb, roughness, clearcoat });

export const CT_TISSUES = {
  bone: tissue("bone", [0.86, 0.8, 0.68], 0.55),
  cartilage: tissue("cartilage", [0.7, 0.8, 0.86], 0.3, 0.4),
  heart: tissue("heart", [0.42, 0.04, 0.05], 0.35, 0.3),
  artery: tissue("artery", [0.7, 0.1, 0.1], 0.3, 0.3),
  vein: tissue("vein", [0.12, 0.2, 0.55], 0.3, 0.3),
  liver: tissue("liver", [0.26, 0.06, 0.04], 0.35, 0.35),
  gallbladder: tissue("gallbladder", [0.25, 0.45, 0.18], 0.3, 0.4),
  stomach: tissue("stomach", [0.72, 0.38, 0.36], 0.4, 0.3),
  pancreas: tissue("pancreas", [0.85, 0.68, 0.4], 0.5),
  spleen: tissue("spleen", [0.4, 0.08, 0.2], 0.35, 0.3),
  kidney: tissue("kidney", [0.5, 0.15, 0.1], 0.35, 0.3),
} as const;

/**
 * A part's tissue from its node extras (`name`, `system`), as refine.py picks
 * it: bones and cartilage by name, then each organ; anything else unknown
 * among the organs takes the stomach's, as there.
 */
export const ctTissueFor = (name: string, system: string): CtTissue => {
  if (system === "skeletal") {
    return name.includes("cartilage") ? CT_TISSUES.cartilage : CT_TISSUES.bone;
  }
  if (name === "heart") return CT_TISSUES.heart;
  if (name === "aorta") return CT_TISSUES.artery;
  if (name.includes("vena cava")) return CT_TISSUES.vein;
  if (name.includes("kidney")) return CT_TISSUES.kidney;
  return name in CT_TISSUES
    ? CT_TISSUES[name as keyof typeof CT_TISSUES]
    : CT_TISSUES.stomach;
};

/** refine.py's passes: organs softened more than bones, whose edges carry shape. */
export const ctSmoothingFor = (system: string): number =>
  system === "skeletal" ? 4 : 12;

/** Taubin's pair: shrink with λ, grow back with μ, so the volume stays. */
const LAMBDA = 0.5;
const MU = -0.53;

/** Each vertex's neighbours along the triangles' edges, as offsets into one list. */
const neighbours = (index: ArrayLike<number>, count: number) => {
  const sets: Set<number>[] = Array.from({ length: count }, () => new Set<number>());
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t] ?? 0;
    const b = index[t + 1] ?? 0;
    const c = index[t + 2] ?? 0;
    sets[a]?.add(b).add(c);
    sets[b]?.add(a).add(c);
    sets[c]?.add(a).add(b);
  }
  const start = new Uint32Array(count + 1);
  sets.forEach((set, i) => {
    start[i + 1] = (start[i] ?? 0) + set.size;
  });
  const list = new Uint32Array(start[count] ?? 0);
  sets.forEach((set, i) => {
    let at = start[i] ?? 0;
    for (const n of set) list[at++] = n;
  });
  return { start, list };
};

const pass = (
  positions: Float32Array,
  start: Uint32Array,
  list: Uint32Array,
  factor: number,
): Float32Array => {
  const next = new Float32Array(positions.length);
  const count = start.length - 1;
  for (let v = 0; v < count; v++) {
    const from = start[v] ?? 0;
    const to = start[v + 1] ?? 0;
    const o = v * 3;
    const x = positions[o] ?? 0;
    const y = positions[o + 1] ?? 0;
    const z = positions[o + 2] ?? 0;
    if (to === from) {
      next[o] = x;
      next[o + 1] = y;
      next[o + 2] = z;
      continue;
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = from; k < to; k++) {
      const n = (list[k] ?? 0) * 3;
      sx += positions[n] ?? 0;
      sy += positions[n + 1] ?? 0;
      sz += positions[n + 2] ?? 0;
    }
    const inv = 1 / (to - from);
    next[o] = x + factor * (sx * inv - x);
    next[o + 1] = y + factor * (sy * inv - y);
    next[o + 2] = z + factor * (sz * inv - z);
  }
  return next;
};

/**
 * Softens the CT slice steps (voxel terraces) with `iterations` Taubin
 * λ|μ rounds, keeping the volume, then works the normals out again. The
 * vertices are welded first, so the smoothing sees the surface whole.
 * Returns the smoothed geometry (a new one when welding changed it).
 */
export const smoothCtSteps = (
  geometry: BufferGeometry,
  iterations: number,
): BufferGeometry => {
  if (iterations <= 0) return geometry;
  const bare = geometry.clone();
  for (const name of Object.keys(bare.attributes)) {
    if (name !== "position") bare.deleteAttribute(name);
  }
  const welded = mergeVertices(bare, 1e-6);
  const index = welded.getIndex();
  const position = welded.getAttribute("position");
  if (!index || !(position instanceof BufferAttribute)) return geometry;
  let positions: Float32Array = Float32Array.from(position.array);
  const { start, list } = neighbours(index.array, position.count);
  for (let i = 0; i < iterations; i++) {
    positions = pass(pass(positions, start, list, LAMBDA), start, list, MU);
  }
  welded.setAttribute("position", new BufferAttribute(positions, 3));
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
};

/** The heart's node in the build (UBERON heart): the target of the heart focus. */
export const CT_HEART_NAME = "heart";
