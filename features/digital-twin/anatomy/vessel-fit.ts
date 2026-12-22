import { Box3, Matrix4, Mesh, type Object3D, Quaternion, Vector3 } from "three";
import { z } from "zod";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";

import { heartWorldBox } from "./heart-geometry";

/**
 * Fits BodyParts3D's vessels to an HRA atlas by anatomy rather than at the
 * heart alone, for Your Twin's female demo body (`fullBodyVesselsOn`). The two
 * donors differ in proportion and stance: anchored at the heart only, the head
 * and neck arteries sat 4–5 cm beside the HRA brain and trachea, and the leg
 * vessels about 5 cm inside the HRA legs, which stand wider apart.
 *
 * Three steps, none of which redraws a vessel:
 * 1. Placed at the heart, so the aorta leaves the HRA heart, and scaled
 *    uniformly, least squares over the brain, trachea and the top and bottom
 *    of the spine.
 * 2. What is left at those landmarks, sideways, front to back and up and
 *    down, eased by height between them, and up and down also at the
 *    kidneys, so they do not ride up with the bottom of the spine: the
 *    vessels bend a little, up and down they stretch a little.
 * 3. Each leg turned and scaled as a whole onto the HRA leg, from the skin's
 *    centre line at mid-thigh and the ankle, eased in from the bottom of the
 *    spine down to the thigh. Mid-thigh rather than higher: the female upper
 *    thigh's skin bulges further back, which put the femoral artery about
 *    5 cm behind the femur.
 */

const structuresSchema = z.array(z.object({ name: z.string() }));

export type LandmarkId = "brain" | "trachea" | "heart" | "spineTop" | "spineBottom";
export const LANDMARKS: readonly LandmarkId[] = [
  "brain",
  "trachea",
  "heart",
  "spineTop",
  "spineBottom",
];
type Landmarks = Readonly<Record<LandmarkId, Vector3>>;

export type Pair = Readonly<{ source: Vector3; target: Vector3 }>;

/**
 * Uniform scale and offset (no turn) taking the sources to the targets, least
 * squares, with `anchor` (one of the pairs) placed exactly.
 */
export const similarityFit = (pairs: readonly Pair[], anchor: Pair) => {
  const sourceMean = anchor.source.clone();
  const targetMean = anchor.target.clone();
  let crossed = 0;
  let spread = 0;
  for (const { source, target } of pairs) {
    const a = source.clone().sub(sourceMean);
    crossed += a.dot(target.clone().sub(targetMean));
    spread += a.lengthSq();
  }
  const scale = crossed / spread;
  return { scale, offset: targetMean.addScaledVector(sourceMean, -scale) };
};

export type Level = Readonly<{ y: number; dx: number; dz: number; dy?: number }>;
type Shift = Readonly<{ dx: number; dy: number; dz: number }>;

/**
 * Between two levels the body may be stretched or squeezed up and down, but
 * never to less than this fraction of its height, so nothing folds over.
 */
const LEAST_STRETCH = 0.5;

/**
 * Below the lowest level (the bottom of the spine) the up-and-down shift fades
 * out over this height (m), through the pelvis: the legs are fitted on their
 * own, and the bladder sits where it should without it.
 */
const PELVIS_FADE = 0.12;

/**
 * The shift by height, sideways, front to back and up and down: linear
 * between levels, held past the ends, except that the up-and-down part fades
 * out below the lowest (`PELVIS_FADE`). That part is left out when it would
 * squeeze any stretch below `LEAST_STRETCH`, or turn it over.
 */
export const heightShift = (levels: readonly Level[]) => {
  const sorted = [...levels].sort((a, b) => a.y - b.y);
  const folds = sorted.some((level, i) => {
    const below = sorted[i - 1];
    if (!below) return false;
    const span = level.y - below.y;
    return level.y + (level.dy ?? 0) - (below.y + (below.dy ?? 0)) < LEAST_STRETCH * span;
  });
  const at = (level: Level): Shift => ({
    dx: level.dx,
    dy: folds ? 0 : (level.dy ?? 0),
    dz: level.dz,
  });
  return (y: number): Shift => {
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (!first || !last) return { dx: 0, dy: 0, dz: 0 };
    if (y <= first.y) {
      const below = at(first);
      return { ...below, dy: below.dy * Math.max(0, 1 - (first.y - y) / PELVIS_FADE) };
    }
    if (y >= last.y) return at(last);
    const upper = sorted.findIndex((level) => level.y >= y);
    const a = at(sorted[upper - 1] ?? first);
    const b = at(sorted[upper] ?? last);
    const ay = (sorted[upper - 1] ?? first).y;
    const by = (sorted[upper] ?? last).y;
    const t = by === ay ? 0 : (y - ay) / (by - ay);
    return {
      dx: a.dx + (b.dx - a.dx) * t,
      dy: a.dy + (b.dy - a.dy) * t,
      dz: a.dz + (b.dz - a.dz) * t,
    };
  };
};

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Centre line of one leg's skin, at a thigh and an ankle height. */
export type LegLine = Readonly<{ top: Vector3; bottom: Vector3 }>;

type Skin = Readonly<{ points: readonly Vector3[]; floor: number; height: number }>;

const skinOf = (points: readonly Vector3[]): Skin | null => {
  if (points.length === 0) return null;
  let floor = Infinity;
  let top = -Infinity;
  for (const { y } of points) {
    floor = Math.min(floor, y);
    top = Math.max(top, y);
  }
  return { points, floor, height: top - floor };
};

/** The lowest height between the legs where the skin closes over the midline. */
export const crotchHeight = (skin: Skin, mid: number): number | null => {
  const near = 0.006 * skin.height;
  const close = skin.points.filter(({ x }) => Math.abs(x - mid) < near).map(({ y }) => y);
  const low = skin.floor + 0.2 * skin.height;
  const high = skin.floor + 0.6 * skin.height;
  const candidates = close.filter((y) => y > low && y < high);
  return candidates.length > 0 ? Math.min(...candidates) : null;
};

const bandCentre = (skin: Skin, mid: number, side: 1 | -1, y: number): Vector3 | null => {
  const half = 0.006 * skin.height;
  const reach = 0.15 * skin.height;
  const centre = new Vector3();
  let count = 0;
  for (const point of skin.points) {
    const out = (point.x - mid) * side;
    if (Math.abs(point.y - y) > half || out <= 0 || out > reach) continue;
    centre.add(point);
    count += 1;
  }
  return count > 0 ? centre.divideScalar(count).setY(y) : null;
};

export const legLine = (
  skin: Skin,
  mid: number,
  crotch: number,
  side: 1 | -1,
): LegLine | null => {
  const at = (fraction: number) =>
    bandCentre(skin, mid, side, skin.floor + fraction * (crotch - skin.floor));
  const top = at(0.65);
  const bottom = at(0.1);
  return top && bottom ? { top, bottom } : null;
};

/** Turns and scales a leg as a whole about its thigh point, onto another leg's line. */
export const legTransform = (from: LegLine, to: LegLine) => {
  const fromAxis = from.bottom.clone().sub(from.top);
  const toAxis = to.bottom.clone().sub(to.top);
  const scale = toAxis.length() / fromAxis.length();
  const turn = new Quaternion().setFromUnitVectors(
    fromAxis.normalize(),
    toAxis.normalize(),
  );
  return {
    turn,
    apply: (point: Vector3) =>
      point.sub(from.top).applyQuaternion(turn).multiplyScalar(scale).add(to.top),
  };
};

/** Every vertex of `root`'s meshes in world space, from those `keep` accepts. */
const worldPoints = (
  root: Object3D,
  keep: (mesh: Mesh) => boolean,
  vertex?: (mesh: Mesh, index: number) => boolean,
): Vector3[] => {
  const points: Vector3[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !keep(node)) return;
    const position = node.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 1) {
      if (vertex && !vertex(node, i)) continue;
      points.push(
        new Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld),
      );
    }
  });
  return points;
};

const centre = (points: readonly Vector3[]): Vector3 | null =>
  points.length > 0
    ? new Box3().setFromPoints([...points]).getCenter(new Vector3())
    : null;

/** The mean of the highest or lowest few per cent of `points`: an end of the spine. */
const endOf = (points: readonly Vector3[], top: boolean): Vector3 | null => {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => (top ? b.y - a.y : a.y - b.y));
  const few = sorted.slice(0, Math.max(1, Math.round(points.length * 0.04)));
  return few
    .reduce((sum, point) => sum.add(point), new Vector3())
    .divideScalar(few.length);
};

const structureNames = new WeakMap<Mesh, readonly string[] | null>();
/** BodyParts3D's structure names, by the `_structure` id on each vertex. */
export const structuresOf = (mesh: Mesh): readonly string[] | null => {
  const known = structureNames.get(mesh);
  if (known !== undefined) return known;
  let node: Object3D | null = mesh;
  while (node && node.userData.structures === undefined) node = node.parent;
  const parsed = structuresSchema.safeParse(node?.userData.structures);
  const names = parsed.success ? parsed.data.map(({ name }) => name) : null;
  structureNames.set(mesh, names);
  return names;
};

/** Vertices of BodyParts3D structures whose name passes `test`, in one system (null: any). */
const structurePoints = (
  body: Object3D,
  system: string | null,
  test: (name: string) => boolean,
): Vector3[] =>
  worldPoints(
    body,
    (mesh) => system === null || mesh.userData.system === system,
    (mesh, index) => {
      const structures = structuresOf(mesh);
      const id = mesh.geometry.getAttribute("_structure")?.getX(index);
      const name = id === undefined ? undefined : structures?.[id];
      return name !== undefined && test(name);
    },
  );

const BRAIN_PART = /nerve|spinal cord|ganglion/;
/** The vertebrae, the atlas and axis (C1, C2) included, as HRA's vertebrae mesh has them. */
const VERTEBRA = /vertebra|^atlas$|^axis$/;

/** BodyParts3D's donor is male; these vessels have no place in a female atlas. */
const MALE_ONLY_VESSEL =
  /penis|testicular|scrot|spermatic|prostat|cremaster|seminal|epididym/;

/** Vertices of male-only vessels, for an atlas from a female donor; null otherwise. */
export const maleOnlyVertices = (organs: Object3D, vessels: Mesh): Uint8Array | null => {
  let female = false;
  organs.traverse((node) => {
    const raw = node instanceof Mesh ? groupKey(node.userData, node.name) : null;
    if (raw && FEMALE_GROUPS.has(normaliseGroup(raw))) female = true;
  });
  const names = structuresOf(vessels);
  const ids = vessels.geometry.getAttribute("_structure");
  if (!female || !names || !ids) return null;
  const mask = new Uint8Array(ids.count);
  for (let i = 0; i < ids.count; i += 1)
    mask[i] = MALE_ONLY_VESSEL.test(names[ids.getX(i)] ?? "") ? 1 : 0;
  return mask;
};
const FEMALE_GROUPS = new Set(["uterus", "ovary", "vagina", "fallopiantube"]);

export type AtlasAnatomy = Readonly<{
  landmarks: Landmarks;
  skin: Skin;
  /** The body's midline, sideways: the middle of the spine. */
  mid: number;
  /** The middle of both kidneys, when the atlas has them. */
  kidneys: Vector3 | null;
}>;

/** BodyParts3D's landmarks, read from its structure names; null when any is missing. */
export const bodyParts3dAnatomy = (
  body: Object3D,
  cardiovascular: Mesh,
): AtlasAnatomy | null => {
  const spine = structurePoints(body, "musculoskeletal", (name) => VERTEBRA.test(name));
  const brain = centre(
    structurePoints(body, "nervous", (name) => !BRAIN_PART.test(name)),
  );
  const trachea = centre(
    structurePoints(body, "respiratory", (name) => name === "trachea"),
  );
  const heart = heartWorldBox(cardiovascular, true)?.getCenter(new Vector3()) ?? null;
  const skin = skinOf(
    worldPoints(body, (mesh) => mesh.userData.system === "integumentary"),
  );
  const kidneys = centre(structurePoints(body, null, (name) => KIDNEY.test(name)));
  return anatomyFrom(brain, trachea, heart, spine, skin, kidneys);
};
const KIDNEY = /^(left|right) kidney$/;

/** An HRA atlas's landmarks, read from its organ groups; null when any is missing. */
export const hraAnatomy = (organs: Object3D): AtlasAnatomy | null => {
  const inGroup =
    (...groups: string[]) =>
    (mesh: Mesh) => {
      const raw = groupKey(mesh.userData, mesh.name);
      return raw !== null && groups.includes(normaliseGroup(raw));
    };
  return anatomyFrom(
    centre(worldPoints(organs, inGroup("allenbrain", "brain"))),
    centre(worldPoints(organs, inGroup("trachea"))),
    centre(worldPoints(organs, inGroup("heart"))),
    worldPoints(organs, inGroup("vertebrae")),
    skinOf(worldPoints(organs, inGroup("skin"))),
    centre(worldPoints(organs, inGroup("kidney"))),
  );
};

const anatomyFrom = (
  brain: Vector3 | null,
  trachea: Vector3 | null,
  heart: Vector3 | null,
  spine: readonly Vector3[],
  skin: Skin | null,
  kidneys: Vector3 | null,
): AtlasAnatomy | null => {
  const spineTop = endOf(spine, true);
  const spineBottom = endOf(spine, false);
  const middle = centre(spine);
  if (!brain || !trachea || !heart || !spineTop || !spineBottom || !middle || !skin)
    return null;
  return {
    landmarks: { brain, trachea, heart, spineTop, spineBottom },
    skin,
    mid: middle.x,
    kidneys,
  };
};

export type VesselFit = Readonly<{
  /** Step 1 alone, as a matrix: for what needs one frame, such as particles. */
  registration: Matrix4;
  /**
   * Which leg a vessel belongs to, from its centre in world space: 1 left,
   * -1 right, 0 near the midline.
   */
  sideOf: (centre: Vector3) => -1 | 0 | 1;
  /**
   * All three steps, in world space; `normal` is turned with the point. With
   * `side` from `sideOf`, the whole vessel follows that leg, so a vessel near
   * the midline is not torn between the two.
   */
  warp: (point: Vector3, normal: Vector3, side?: -1 | 0 | 1) => void;
}>;

/** Closer to the midline than this (m), a vessel is shared by both legs. */
const MIDLINE = 0.03;

/** The fit of BodyParts3D (`source`) onto an HRA atlas (`target`), both in world space. */
/** An up-and-down level at the kidneys, between the spine's ends; null without them. */
const kidneyLevel = (
  from: Vector3 | null,
  to: Vector3 | null,
  registered: (point: Vector3) => Vector3,
  levels: readonly Level[],
): Level | null => {
  if (!from || !to) return null;
  const at = registered(from.clone());
  const heights = levels.map((level) => level.y);
  if (at.y <= Math.min(...heights) || at.y >= Math.max(...heights)) return null;
  const { dx, dz } = heightShift(levels)(at.y);
  return { y: at.y, dx, dy: to.y - at.y, dz };
};

export const fitVessels = (
  source: AtlasAnatomy,
  target: AtlasAnatomy,
): VesselFit | null => {
  const pairs = LANDMARKS.map((id) => ({
    source: source.landmarks[id],
    target: target.landmarks[id],
  }));
  const heart = pairs[LANDMARKS.indexOf("heart")];
  if (!heart) return null;
  const { scale, offset } = similarityFit(pairs, heart);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const registered = (point: Vector3) => point.multiplyScalar(scale).add(offset);
  // Levels at each landmark's registered height, so each lands where it should.
  const levels = pairs.map(({ source: from, target: to }) => {
    const at = registered(from.clone());
    return { y: at.y, dx: to.x - at.x, dy: to.y - at.y, dz: to.z - at.z };
  });
  // The kidneys set the height only; sideways and front to back stay as eased.
  const kidneys = kidneyLevel(source.kidneys, target.kidneys, registered, levels);
  const shift = heightShift(kidneys ? [...levels, kidneys] : levels);
  const stepTwo = (point: Vector3) => {
    registered(point);
    const { dx, dy, dz } = shift(point.y);
    return point.add(new Vector3(dx, dy, dz));
  };

  const sourceSkin = skinOf(source.skin.points.map((point) => stepTwo(point.clone())));
  const sourceMid = stepTwo(source.landmarks.spineBottom.clone()).x;
  const sourceCrotch = sourceSkin && crotchHeight(sourceSkin, sourceMid);
  const targetCrotch = crotchHeight(target.skin, target.mid);
  if (!sourceSkin || sourceCrotch === null || targetCrotch === null) return null;
  const lines = ([1, -1] as const).map((side) => {
    const from = legLine(sourceSkin, sourceMid, sourceCrotch, side);
    const to = legLine(target.skin, target.mid, targetCrotch, side);
    return from && to ? { from, transform: legTransform(from, to) } : null;
  });
  const [left, right] = lines;
  if (!left || !right) return null;
  // Eased in from the bottom of the spine, where the aorta divides, down to the
  // thigh, so the pelvis takes up the donors' different hip heights gently. It
  // is read before the legs move; the hands, further out, keep still.
  const easeTop = target.landmarks.spineBottom.y;
  const easeBottom = Math.min(left.from.top.y, right.from.top.y);
  const handsFrom = 0.105 * source.skin.height * scale;
  const handsTo = 0.118 * source.skin.height * scale;
  if (!(easeTop > easeBottom)) return null;

  const leg = new Vector3();
  const turned = new Vector3();
  return {
    registration: new Matrix4().makeScale(scale, scale, scale).setPosition(offset),
    sideOf: (centre) => {
      const out = stepTwo(centre.clone()).x - sourceMid;
      if (Math.abs(out) < MIDLINE) return 0;
      return out > 0 ? 1 : -1;
    },
    warp: (point, normal, side = 0) => {
      stepTwo(point);
      const out = point.x - sourceMid;
      const weight =
        smoothstep(easeTop, easeBottom, point.y) *
        // At the midline the two legs meet; below the crotch each leg is whole.
        (side === 0
          ? Math.max(
              smoothstep(0.005, MIDLINE, Math.abs(out)),
              smoothstep(sourceCrotch + 0.01, sourceCrotch - 0.03, point.y),
            )
          : 1) *
        (1 - smoothstep(handsFrom, handsTo, Math.abs(out)));
      if (weight <= 0) return;
      const { transform } = (side === 0 ? out > 0 : side > 0) ? left : right;
      transform.apply(leg.copy(point));
      point.lerp(leg, weight);
      turned.copy(normal).applyQuaternion(transform.turn);
      normal.lerp(turned, weight).normalize();
    },
  };
};
