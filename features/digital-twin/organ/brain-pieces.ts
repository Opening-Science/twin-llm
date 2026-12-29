import { type BufferGeometry, Color, Mesh, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import {
  type BrainAreaId,
  type BrainNode,
  brainRegionOf,
} from "@/packages/anatomy/brain-regions";

import {
  createLayerMaterial,
  createLayerUniforms,
  LAYER_COLOURS,
  setBlendMode,
} from "../anatomy/layer-material";
import { disposeObject3D } from "../dispose-object";
import {
  areaRegions,
  type BrainPage,
  type HiddenArea,
  type InnerArea,
  isNamedArea,
  isRegionOf,
  NAMED_AREAS,
  type NamedArea,
} from "./brain-areas";
import {
  DEEP_BRAIN,
  type DeepPartPage,
  type InsidePart,
  insidePartOf,
} from "./brain-inside";
import { organGlassUniforms } from "./organ-glass";

/**
 * The brain drawn from its regions file (#1336): whole, in its lobes, cerebellum
 * and brainstem, or one of those alone in its regions. Each is named where it can
 * be seen.
 *
 * The file has 283 meshes. Drawn one by one they cost 283 draws a frame, so what
 * carries one name is merged into one mesh.
 */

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

/** The deep parts' colours: further apart than the areas', since they are seen through glass. */
const INSIDE_COLOURS: Readonly<Record<InsidePart, string>> = {
  "corpus-callosum": "#f2ead6",
  fornix: "#e3b04b",
  "brain-ventricles": "#7fb2c9",
  "basal-ganglia": "#cf7f5b",
  thalamus: "#9a86c4",
  hypothalamus: "#d98cab",
  hippocampus: "#7fb08a",
  amygdala: "#c2574f",
};

export type BrainPiece = Readonly<{
  /** The area or region it is; null for what is drawn without a name. */
  id: string | null;
  mesh: Mesh;
  /** Drawn as glass, since other pieces lie inside it. */
  glass: boolean;
}>;

/**
 * Regions that enclose others of their page, which no side would show: the
 * midbrain's tegmentum around the red nucleus and the substantia nigra, and what
 * lies between the named regions of the thalamus and of the amygdala. The white
 * matter fills most of the brain around its own tracts.
 */
const ENCLOSING: ReadonlySet<string> = new Set([
  "midbrain_tegmentum",
  "thalamus",
  "amygdaloid_complex",
  "white_matter_of_forebrain",
  "white_matter_of_hindbrain",
]);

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
 * The shapes of a loaded regions file, sorted by `sort`: a name, null for what is
 * drawn without one, or undefined for what is left out. The file itself is freed.
 */
const sortedShapes = (
  root: Object3D,
  sort: (region: BrainNode) => string | null | undefined,
): ReadonlyMap<string | null, BufferGeometry> => {
  root.updateMatrixWorld(true);
  const shapes = new Map<string | null, BufferGeometry[]>();
  root.traverse((object) => {
    if (!isMesh(object)) return;
    const region = brainRegionOf(fileName(object));
    const id = region === null ? undefined : sort(region);
    if (id === undefined) return;
    shapes.set(id, [...(shapes.get(id) ?? []), placedGeometry(object)]);
  });
  disposeObject3D(root);
  return new Map(
    [...shapes].flatMap(([id, parts]) => {
      // Null when the shapes cannot be joined, which its type does not say.
      const merged = mergeGeometries(parts) as BufferGeometry | null;
      for (const part of parts) part.dispose();
      return merged ? [[id, merged] as const] : [];
    }),
  );
};

/**
 * One mesh for each name and one for what has none. Throws when a name has no
 * shape, so a picture never quietly lacks a part its list names.
 */
const piecesOf = (
  shapes: ReadonlyMap<string | null, BufferGeometry>,
  names: readonly string[],
  colourOf: (id: string | null) => string,
  isGlass: (id: string | null) => boolean = (id) => id !== null && ENCLOSING.has(id),
): readonly BrainPiece[] => {
  if (names.some((name) => !shapes.has(name))) {
    for (const shape of shapes.values()) shape.dispose();
    throw new Error("brain-regions-incomplete");
  }
  return [...names, null].flatMap((id): BrainPiece[] => {
    const shape = shapes.get(id);
    if (shape === undefined) return [];
    const glass = isGlass(id);
    const colour = colourOf(id);
    const material = createLayerMaterial({
      colour,
      vertexColors: false,
      uniforms: glass ? organGlassUniforms(colour) : createLayerUniforms(0),
    });
    const mesh = new Mesh(shape, material);
    if (glass) {
      setBlendMode(material, "blend");
      // Drawn after what lies inside it.
      Object.assign(mesh, { renderOrder: 2 });
    }
    return [{ id, mesh, glass }];
  });
};

/** The whole brain, one mesh for each named area. */
export const brainPieces = (root: Object3D): readonly BrainPiece[] =>
  piecesOf(
    sortedShapes(root, ({ area }) =>
      isNamedArea(area)
        ? area
        : area === null || UNNAMED_AREAS.has(area)
          ? null
          : undefined,
    ),
    NAMED_AREAS,
    (id) => (isNamedArea(id) ? AREA_COLOURS[id] : LAYER_COLOURS.nervous),
  );

/** Steps of hue and lightness, so that two regions beside each other tell apart. */
const SHADES: readonly (readonly [hue: number, lightness: number])[] = [
  [0, 0],
  [0.035, -0.09],
  [-0.03, 0.06],
  [0.015, -0.17],
  [-0.05, -0.05],
];

/** The colours of the areas the whole brain does not name. */
const HIDDEN_COLOURS: Readonly<Record<HiddenArea | InnerArea, string>> = {
  insula: "#c46fb2",
  "cingulate-gyrus": "#86a9c9",
  "parahippocampal-gyrus": "#7fc39c",
  "olfactory-areas": "#b3c06e",
  "white-matter": "#c9b85e",
  "other-deep-parts": "#68c2b0",
};

/** The first colour of every page but those of the six areas the whole brain names. */
const OTHER_COLOURS = { ...INSIDE_COLOURS, ...HIDDEN_COLOURS };

/**
 * A deep part has up to 16 regions and many of them touch, so its colours go
 * further: a fixed step round the hues for each region, with the lightness taking
 * turns. Of the steps tried these keep the most alike two regions furthest apart.
 */
const DEEP_HUE_STEP = 0.275;
const DEEP_LIGHTNESS = [0, -0.14, 0.14] as const;

/** A region's colour: its area's or its deep part's own first, then steps away from it. */
export const regionColour = (
  area: NamedArea | HiddenArea | InnerArea | DeepPartPage,
  index: number,
): string => {
  const colour = new Color(isNamedArea(area) ? AREA_COLOURS[area] : OTHER_COLOURS[area]);
  const [hue, lightness] = isNamedArea(area)
    ? SHADES[index % SHADES.length]!
    : [index * DEEP_HUE_STEP, DEEP_LIGHTNESS[index % DEEP_LIGHTNESS.length]!];
  return `#${colour.offsetHSL(hue, 0, lightness).getHexString()}`;
};

/** What the whole brain's picture draws of a region, named or not. */
const isOutside = ({ area }: BrainNode): boolean =>
  area === null || isNamedArea(area) || UNNAMED_AREAS.has(area);

/**
 * The deep parts inside the outer brain, which is one shell of glass. One half,
 * as for a single area, so that they can be looked at from the middle as well.
 */
const insidePieces = (root: Object3D): readonly BrainPiece[] =>
  piecesOf(
    sortedShapes(root, (region) =>
      region.side !== "left"
        ? undefined
        : (insidePartOf(region) ?? (isOutside(region) ? null : undefined)),
    ),
    areaRegions(DEEP_BRAIN).map((part) => part.group),
    (id) => (id === null ? LAYER_COLOURS.nervous : INSIDE_COLOURS[id as InsidePart]),
    (id) => id === null,
  );

/**
 * One area alone, one mesh for each of its regions. Only the half on the body's
 * left is drawn: the file's other half is its mirror copy, and without it the
 * inner side of a lobe can be seen too. A region whose name does not fit its place
 * is drawn in the plain grey of a part nobody claims.
 */
export const areaPieces = (root: Object3D, area: BrainPage): readonly BrainPiece[] => {
  if (area === DEEP_BRAIN) return insidePieces(root);
  const keys = areaRegions(area).map((region) => region.group);
  return piecesOf(
    sortedShapes(root, (region) =>
      !isRegionOf(area, region) || region.side !== "left"
        ? undefined
        : region.name === null
          ? null
          : region.key,
    ),
    keys,
    (id) =>
      id === null ? LAYER_COLOURS.unassigned : regionColour(area, keys.indexOf(id)),
  );
};
