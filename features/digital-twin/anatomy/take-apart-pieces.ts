import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  type Material,
  type Matrix4,
  Mesh,
  type Object3D,
  type Side,
  type Texture,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { type TakeApartLayer } from "@/packages/anatomy/take-apart";

import { type PreparedAtlas } from "./prepare-atlas";
import { type RootFit } from "./standalone-vasculature";
import { structuresOf } from "./vessel-fit";

/**
 * The pieces the twin comes apart into (#935), all in the atlas root's own
 * frame, so the slider's one batched mesh sits beside the atlas it replaces:
 *
 * - bones: BodyParts3D's 203 named bones, each its own piece, placed by the
 *   same anatomy fit that placed its vessels (`vesselFitOf`), so they meet.
 *   On HRA female her own pelvis and the s0859 ribcage take the place of
 *   BodyParts3D's hip bones, sacrum and ribs.
 * - organs: the atlas's own organs, its heart included.
 * - vessels: BodyParts3D's vessel tree as one piece, head to feet, by the
 *   same fit. Its heart is left out, so it starts at the aorta and the venae
 *   cavae, and on a female atlas so are the male donor's genital vessels. Its
 *   neck is as the source has it: nothing is drawn in.
 * - body: the surface, given by the caller.
 */
export type TakeApartPiece = Readonly<{
  name: string;
  layer: TakeApartLayer;
  /** Centred on its own middle; `home` puts it back. */
  geometry: BufferGeometry;
  home: Vector3;
  size: Vector3;
  colour: Color;
  /** Where the piece's shape comes from, for the sources line. */
  source: TakeApartSource;
  /**
   * Shown only in the grid, with its name: too thin to read in the layers,
   * where it would look like a stray line (the eyes' nerves, the urethra).
   */
  gridOnly?: boolean;
  /** The body surface only: the scan's own texture (shared with the scan) or vertex colours. */
  map?: Texture | null;
  vertexColors?: boolean;
  side?: Side;
}>;

/** "scan": the open scan's own surface, credited by the panel's line, not in the sources list. */
export type TakeApartSource = "hra" | "bodyparts3d" | "s0859" | "anny" | "scan";

/** BodyParts3D's bones her own pelvis (HRA female's) stands for. */
export const HER_OWN_PELVIS = /^(left|right) hip$|sacrum/;
/**
 * BodyParts3D's bones her own ribcage (s0859) stands for, when it is loaded:
 * without it she keeps BodyParts3D's, and the page says so.
 */
export const HER_OWN_RIBCAGE = /\brib$|stern|costal|xiphoid|manubrium/;

/** A few BodyParts3D bone names are region names; shown as the bone they are. */
export const BONE_NAMES: Readonly<Record<string, string>> = {
  "left hip": "left hip bone",
  "right hip": "right hip bone",
  "right thigh": "right femur",
  "left thigh": "left femur",
  "left knee": "left kneecap",
  "right knee": "right kneecap",
  "left cheek": "left cheekbone",
  "right cheek": "right cheekbone",
};

/** HRA organ groups that are not organs to lay out: the vessel tree comes on its own, the mouth is a cavity. */
const NOT_AN_ORGAN = new Set(["bloodvasculature", "mouth"]);

/** HRA female's skeleton groups kept with BodyParts3D's bones: her pelvis and the s0859 ribcage. */
const HER_SKELETON = new Set([
  "pelvis",
  "ribs",
  "sternum",
  "manubrium",
  "costalcartilages",
]);
/** The s0859 ribcage's groups; HRA female has a sternum of its own, which the ribcage replaces. */
const RIBCAGE_GROUPS = new Set(["ribs", "sternum", "costalcartilages"]);

/** BodyParts3D's heart, its walls, valves and coronaries: the atlas's own heart stands for it. */
export const HEART_STRUCTURE =
  /atrium|ventricle|myocardial|valve|papillary|coronary|cardiac vein|interventricular|^(left|right) marginal vein$|conus artery/;

/** BodyParts3D's donor is male; these vessels have no place on her. */
const MALE_ONLY_VESSEL =
  /penis|testicular|scrot|spermatic|prostat|cremaster|seminal|epididym/;

/** HRA's own nervous organs; any other nervous part is a peripheral nerve added from Z-Anatomy. */
const HRA_NERVOUS = new Set(["allenbrain", "brain", "spinalcord", "nerveseye"]);
const isPeripheralNerve = (part: Readonly<{ system: string; group: string | null }>) =>
  part.system === "nervous" && !HRA_NERVOUS.has(part.group ?? "");

const BONE = new Color("#e6dccb");
const VESSEL = new Color("#b83a32");
const ORGAN = new Color("#c98b6b");

/** A mesh's positions, as plain floats, moved by `matrix`; indexed, normals made. */
export const bakedGeometry = (mesh: Mesh, matrix: Matrix4): BufferGeometry => {
  const source = mesh.geometry.getAttribute("position");
  const positions = new Float32Array(source.count * 3);
  for (let i = 0; i < source.count; i += 1)
    positions.set([source.getX(i), source.getY(i), source.getZ(i)], i * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const index = mesh.geometry.index;
  if (index) geometry.setIndex(new BufferAttribute(Uint32Array.from(index.array), 1));
  geometry.applyMatrix4(matrix);
  geometry.computeVertexNormals();
  return geometry;
};

/** Centres a geometry on its box's middle; returns where that middle was and its size. */
const centred = (geometry: BufferGeometry) => {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox ?? new Box3();
  const home = box.getCenter(new Vector3());
  geometry.translate(-home.x, -home.y, -home.z);
  geometry.computeBoundingBox();
  return { home, size: box.getSize(new Vector3()) };
};

/**
 * BodyParts3D's named structures in `mesh` whose name passes `keep`, one
 * geometry each, in fit space then moved by `intoRoot`. A whole structure
 * follows the leg its centre is on, so no bone tears at the hip.
 */
export const fittedStructures = (
  mesh: Mesh,
  keep: (name: string) => boolean,
  fit: RootFit,
): readonly Readonly<{ name: string; geometry: BufferGeometry }>[] => {
  const names = structuresOf(mesh);
  const ids = mesh.geometry.getAttribute("_structure");
  const index = mesh.geometry.index;
  const position = mesh.geometry.getAttribute("position");
  if (!names || !ids || !index) return [];
  mesh.updateWorldMatrix(true, false);
  const triangles = new Map<number, number[]>();
  for (let t = 0; t < index.count; t += 3) {
    const id = ids.getX(index.getX(t));
    if (!keep(names[id] ?? "")) continue;
    const list = triangles.get(id) ?? [];
    list.push(t);
    triangles.set(id, list);
  }
  const point = new Vector3();
  const normal = new Vector3();
  const out: { name: string; geometry: BufferGeometry }[] = [];
  for (const [id, list] of triangles) {
    const remap = new Map<number, number>();
    for (const t of list)
      for (let k = 0; k < 3; k += 1) {
        const vertex = index.getX(t + k);
        if (!remap.has(vertex)) remap.set(vertex, remap.size);
      }
    const positions = new Float32Array(remap.size * 3);
    const centre = new Vector3();
    for (const [vertex, at] of remap) {
      point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld);
      positions.set([point.x, point.y, point.z], at * 3);
      centre.add(point);
    }
    const side = fit.fit.sideOf(centre.divideScalar(remap.size));
    for (let at = 0; at < remap.size; at += 1) {
      point.fromArray(positions, at * 3);
      fit.fit.warp(point, normal.set(0, 1, 0), side);
      point.applyMatrix4(fit.intoRoot);
      positions.set([point.x, point.y, point.z], at * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setIndex(
      list.flatMap((t) => [0, 1, 2].map((k) => remap.get(index.getX(t + k)) ?? 0)),
    );
    geometry.computeVertexNormals();
    out.push({ name: names[id] ?? "", geometry });
  }
  return out;
};

const colourOf = (material: Material | Material[], fallback: Color): Color => {
  const first = Array.isArray(material) ? material[0] : material;
  const colour = (first as { color?: unknown } | undefined)?.color;
  return colour instanceof Color ? colour.clone() : fallback.clone();
};

/** "#VH_M_kidney_left" → "kidney left". */
export const organName = (name: string): string =>
  name
    .replace(/^#?VH_?[MF]_?/i, "")
    .replace(/^#?VH[MF]/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/V\d+$/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    // HRA's "other urethra" is the urethra.
    .replace(/^other /, "");

export type TakeApartInput = Readonly<{
  atlas: PreparedAtlas;
  /** The fit that placed BodyParts3D's vessels in the atlas root. */
  fit: RootFit;
  /** BodyParts3D, loaded afresh; only its bones are read. */
  bodyParts3d: Object3D;
  female: boolean;
  /** The body surface, already in the atlas root's frame; null leaves the layer out. */
  surface: BufferGeometry | null;
  /** Whose surface it is: the demo body (ANNY) by default, or the open scan's own. */
  surfaceFrom?: Readonly<{
    source: "anny" | "scan";
    map: Texture | null;
    vertexColors: boolean;
    side?: Side;
  }>;
}>;

/** Every piece the twin comes apart into, in the atlas root's frame. */
export const takeApartPieces = (input: TakeApartInput): readonly TakeApartPiece[] => {
  const { atlas, fit, bodyParts3d, female, surface, surfaceFrom } = input;
  const pieces: TakeApartPiece[] = [];
  const add = (
    name: string,
    layer: TakeApartLayer,
    geometry: BufferGeometry,
    colour: Color,
    source: TakeApartSource,
    gridOnly = false,
  ) =>
    pieces.push({
      name,
      layer,
      geometry,
      colour,
      source,
      gridOnly,
      ...centred(geometry),
    });

  atlas.root.updateMatrixWorld(true);
  const fromWorld = atlas.root.matrixWorld.clone().invert();
  const inRoot = (mesh: Mesh) => fromWorld.clone().multiply(mesh.matrixWorld);

  bodyParts3d.updateMatrixWorld(true);
  let boneMesh: Mesh | null = null;
  let vesselMesh: Mesh | null = null;
  bodyParts3d.traverse((node) => {
    // BodyParts3D's bones (its muscles are another mesh of the same system).
    if (node instanceof Mesh && node.name === "musculoskeletalbone") boneMesh ??= node;
    if (node instanceof Mesh && node.name === "cardiovascularorgan") vesselMesh ??= node;
  });
  // The vessel tree, head to feet, by the same fit as the bones, so they meet.
  // Its heart is left out (the atlas's own heart is the organ), so it starts at
  // the aorta and the venae cavae.
  if (vesselMesh) {
    const branches = fittedStructures(
      vesselMesh,
      (name) =>
        name !== "" &&
        !HEART_STRUCTURE.test(name) &&
        !(female && MALE_ONLY_VESSEL.test(name)),
      fit,
    );
    const tree = mergeGeometries(
      branches.map((branch) => branch.geometry),
      false,
    );
    if (tree) {
      tree.computeVertexNormals();
      add("blood vessels", "vessels", tree, VESSEL, "bodyparts3d");
    }
  }
  // Her own ribcage only if the placed s0859 copy is in the atlas (HRA
  // female has no ribs of its own, only a sternum).
  const ribcage =
    female &&
    atlas.parts.some((part) => part.layer === "skeleton" && part.group === "ribs");
  if (boneMesh)
    for (const bone of fittedStructures(
      boneMesh,
      (name) =>
        name !== "" &&
        !(female && HER_OWN_PELVIS.test(name)) &&
        !(ribcage && HER_OWN_RIBCAGE.test(name)),
      fit,
    ))
      add(
        BONE_NAMES[bone.name] ?? bone.name,
        "bones",
        bone.geometry,
        BONE,
        "bodyparts3d",
      );

  for (const part of atlas.parts) {
    const group = part.group ?? "";
    if (part.layer === "skeleton") {
      if (!female || !HER_SKELETON.has(group)) continue;
      // The pelvis is HRA female's own; the ribcage is s0859's, named in its
      // extras. Without the ribcage, HRA female's own sternum stays.
      const own = !(ribcage && RIBCAGE_GROUPS.has(group));
      const name = own ? group : String(part.mesh.userData.name ?? group);
      add(
        name,
        "bones",
        bakedGeometry(part.mesh, inRoot(part.mesh)),
        BONE,
        own ? "hra" : "s0859",
      );
      continue;
    }
    if (part.layer !== "organs") continue;
    // The atlas's own vessel tree gives way to BodyParts3D's whole one above;
    // the peripheral nerves are not organs to lay out.
    if (group === "bloodvasculature" || isPeripheralNerve(part)) continue;
    if (NOT_AN_ORGAN.has(group)) continue;
    // A bone the atlas files with the organs (the hyoid) is already among BodyParts3D's bones.
    const organ = organName(part.name);
    if (pieces.some((piece) => piece.layer === "bones" && piece.name === organ)) continue;
    add(
      organ,
      "organs",
      bakedGeometry(part.mesh, inRoot(part.mesh)),
      colourOf(part.mesh.material, ORGAN),
      "hra",
      // Too thin to read in the layers: the eyes' nerves, and the urethra,
      // which without the body around it hangs below the prostate as a thread.
      group === "nerveseye" || organ === "urethra",
    );
  }
  if (surface) {
    const from = surfaceFrom ?? { source: "anny", map: null, vertexColors: false };
    add("body surface", "body", surface, new Color("#d9c2b0"), from.source);
    const piece = pieces[pieces.length - 1];
    if (piece && (from.map || from.vertexColors || from.side !== undefined))
      pieces[pieces.length - 1] = {
        ...piece,
        map: from.map,
        vertexColors: from.vertexColors,
        side: from.side,
      };
  }
  return pieces;
};

/** The sources the pieces on screen come from, in a fixed order. */
export const sourcesOf = (
  pieces: readonly TakeApartPiece[],
): readonly TakeApartSource[] => {
  const seen = new Set(pieces.map((piece) => piece.source));
  return (["hra", "bodyparts3d", "s0859", "anny", "scan"] as const).filter((source) =>
    seen.has(source),
  );
};
