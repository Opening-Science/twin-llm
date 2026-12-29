import { type BufferGeometry, Mesh, type Object3D, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import {
  BRAIN_AREAS,
  type BrainAreaId,
  brainRegionOf,
} from "@/packages/anatomy/brain-regions";

import {
  createLayerMaterial,
  createLayerUniforms,
  LAYER_COLOURS,
} from "../anatomy/layer-material";
import { disposeObject3D } from "../dispose-object";
import { type OrganAnchor } from "./organ-anchors";
import { type LabelScreen, type OrganLabel } from "./organ-labels";

/**
 * The brain drawn from its regions (#1336): the lobes, the cerebellum and the
 * brainstem, each in a colour of its own and named where it can be seen.
 *
 * The regions file has 283 meshes. Drawn one by one they cost 283 draws a frame,
 * so the regions of one area are merged into one mesh.
 */

/** The areas that are named on the whole brain, in the page's order. */
export const NAMED_AREAS = [
  "frontal-lobe",
  "parietal-lobe",
  "temporal-lobe",
  "occipital-lobe",
  "cerebellum",
  "brainstem",
] as const satisfies readonly BrainAreaId[];

export type NamedArea = (typeof NAMED_AREAS)[number];

const isNamed = (area: BrainAreaId | null): area is NamedArea =>
  area !== null && (NAMED_AREAS as readonly string[]).includes(area);

/**
 * Areas drawn without a name: they reach the surface in a fold or on the inner
 * side of a half, and would leave a hole there. What lies deeper is not drawn.
 */
const UNNAMED_AREAS: ReadonlySet<BrainAreaId> = new Set([
  "insula",
  "cingulate-gyrus",
  "hippocampus",
  "olfactory-areas",
]);

/**
 * Muted tissue colours around the atlas's own nerve colour, so that the areas
 * tell apart and still read as one brain. Not brand tokens, for the reason given
 * at `LAYER_COLOURS`.
 */
const AREA_COLOURS: Readonly<Record<NamedArea, string>> = {
  "frontal-lobe": "#e6c37e",
  "parietal-lobe": "#d99b78",
  "temporal-lobe": "#b9bd86",
  "occipital-lobe": "#c98a93",
  cerebellum: "#b59a7c",
  brainstem: "#ece0c2",
};

export type BrainPiece = Readonly<{
  /** The area it is; null for what is drawn without a name. */
  area: NamedArea | null;
  mesh: Mesh;
}>;

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

/** The node's name as the file has it: the loader renames a node whose name is taken. */
const fileName = (object: Object3D): string => {
  const own: unknown = object.userData.name;
  return typeof own === "string" ? own : object.name;
};

/** The region's shape alone, where it stands in the file's own frame. */
const placedGeometry = (mesh: Mesh): BufferGeometry => {
  const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
  }
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  return geometry;
};

/**
 * One mesh for each named area and one for everything drawn without a name, made
 * from a loaded regions file, which is freed. Throws when the file lacks one of
 * the named areas: the page then keeps the brain it already shows.
 */
export const brainPieces = (root: Object3D): readonly BrainPiece[] => {
  root.updateMatrixWorld(true);
  const shapes = new Map<NamedArea | null, BufferGeometry[]>();
  root.traverse((object) => {
    if (!isMesh(object)) return;
    const region = brainRegionOf(fileName(object));
    if (region === null) return;
    const { area } = region;
    if (area !== null && !isNamed(area) && !UNNAMED_AREAS.has(area)) return;
    const piece = isNamed(area) ? area : null;
    shapes.set(piece, [...(shapes.get(piece) ?? []), placedGeometry(object)]);
  });
  disposeObject3D(root);
  const pieces = [...NAMED_AREAS, null].flatMap((area): BrainPiece[] => {
    const parts = shapes.get(area) ?? [];
    const merged = parts.length === 0 ? null : (mergeGeometries(parts) as unknown);
    for (const part of parts) part.dispose();
    if (!merged) return [];
    const material = createLayerMaterial({
      colour: area === null ? LAYER_COLOURS.nervous : AREA_COLOURS[area],
      vertexColors: false,
      uniforms: createLayerUniforms(0),
    });
    return [{ area, mesh: new Mesh(merged as BufferGeometry, material) }];
  });
  if (NAMED_AREAS.some((area) => !pieces.some((piece) => piece.area === area))) {
    for (const { mesh } of pieces) disposeObject3D(mesh);
    throw new Error("brain-regions-incomplete");
  }
  return pieces;
};

/** The dots to show while the camera looks from one direction. */
export type AnchorView = Readonly<{
  /** From the brain towards the reader, in the scene (z up, the face towards −y). */
  from: readonly [number, number, number];
  anchors: readonly OrganAnchor[];
}>;

const VIEWS: readonly AnchorView["from"][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** The picture is looked at in this many cells across the brain's longest side. */
const CELLS = 48;
/** A part seen in fewer cells than this gets no name from that side. */
const LEAST_CELLS = 3;

/**
 * For each of six directions, a dot on every part that can be seen from there:
 * the front-most point of each cell decides which part the cell shows, and a
 * part's dot is its seen point nearest the middle of what is seen of it. So a
 * name never points through one lobe at another behind it. `id` null hides
 * what lies behind it and gets no dot. Call it once the scene's transforms are
 * final.
 */
export const seenAnchors = (
  parts: readonly Readonly<{ id: string | null; mesh: Mesh }>[],
): readonly AnchorView[] => {
  const points: number[] = [];
  const owner: number[] = [];
  const at = new Vector3();
  parts.forEach(({ mesh }, part) => {
    const positions = mesh.geometry.getAttribute("position");
    if (positions === undefined) return;
    for (let index = 0; index < positions.count; index += 1) {
      mesh.localToWorld(at.fromBufferAttribute(positions, index));
      points.push(at.x, at.y, at.z);
      owner.push(part);
    }
  });
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  points.forEach((value, index) => {
    const axis = index % 3;
    low[axis] = Math.min(low[axis]!, value);
    high[axis] = Math.max(high[axis]!, value);
  });
  const cell = Math.max(...high.map((value, axis) => value - low[axis]!)) / CELLS;
  if (!(cell > 0) || !Number.isFinite(cell)) return [];

  return VIEWS.map((from) => {
    const depthAxis = from.findIndex((value) => value !== 0);
    const [across, along] = [0, 1, 2].filter((axis) => axis !== depthAxis) as [
      number,
      number,
    ];
    /** For each cell, which point is front-most. */
    const front = new Map<number, number>();
    const depth = (point: number): number =>
      points[point * 3 + depthAxis]! * from[depthAxis]!;
    for (let point = 0; point < owner.length; point += 1) {
      const u = Math.floor((points[point * 3 + across]! - low[across]!) / cell);
      const v = Math.floor((points[point * 3 + along]! - low[along]!) / cell);
      const key = u * (CELLS + 1) + v;
      const known = front.get(key);
      if (known === undefined || depth(point) > depth(known)) front.set(key, point);
    }
    const seen = [...front.values()];
    const anchors = parts.flatMap(({ id }, part): OrganAnchor[] => {
      const own = seen.filter((point) => owner[point] === part);
      if (id === null || own.length < LEAST_CELLS) return [];
      const middle = (axis: number): number =>
        own.reduce((sum, point) => sum + points[point * 3 + axis]!, 0) / own.length;
      const [u, v] = [middle(across), middle(along)];
      const away = (point: number): number =>
        Math.hypot(points[point * 3 + across]! - u, points[point * 3 + along]! - v);
      const best = own.reduce((a, b) => (away(b) < away(a) ? b : a));
      return [
        {
          id,
          position: [points[best * 3]!, points[best * 3 + 1]!, points[best * 3 + 2]!],
        },
      ];
    });
    return { from, anchors };
  });
};

/** The dots of the direction nearest to where the reader looks from. */
export const anchorsFacing = (
  views: readonly AnchorView[],
  towardsReader: Readonly<{ x: number; y: number; z: number }>,
): readonly OrganAnchor[] => {
  const facing = ({ from }: AnchorView): number =>
    from[0] * towardsReader.x + from[1] * towardsReader.y + from[2] * towardsReader.z;
  return views.length === 0
    ? []
    : views.reduce((best, view) => (facing(view) > facing(best) ? view : best)).anchors;
};

/**
 * The names once the areas are drawn: one for each area, and those of the parts
 * beside the brain. The whole brain's own name goes: its areas stand in for it.
 */
export const brainLabels = (labels: readonly OrganLabel[]): readonly OrganLabel[] => [
  ...NAMED_AREAS.map((area): OrganLabel => ({
    id: area,
    text: BRAIN_AREAS[area],
    side: "right",
    href: null,
  })),
  ...labels.slice(1),
];

/**
 * Each name on the side of the picture its dot is nearer to. The brain is turned
 * right round, so a fixed side would draw its lines across it.
 */
export const onNearerSide = (
  labels: readonly OrganLabel[],
  screen: LabelScreen,
): readonly OrganLabel[] =>
  labels.map((label) => {
    const dot = screen.dots.find((row) => row.id === label.id);
    return dot ? { ...label, side: dot.x < screen.width / 2 ? "left" : "right" } : label;
  });
