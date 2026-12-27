import { Box3, type Material, type Mesh, type Object3D, Vector3 } from "three";

import { classifyAtlasNode } from "@/packages/anatomy/atlas-nodes";
import { groupKey, nameGroupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { groupLabel, type AtlasGroup, type PartView } from "@/packages/anatomy/highlight";
import { ATLAS_LAYER_IDS, type AtlasLayerId } from "@/packages/anatomy/layers";
import { type AtlasEntry } from "@/packages/anatomy/manifest";
import { isSystemId, type OrganSystem, type SystemId } from "@/packages/anatomy/systems";

import { disposeObject3D } from "../dispose-object";
import { attachDepthPrepass, createDepthPrepassMaterial } from "./depth-prepass";
import {
  createLayerMaterial,
  createLayerUniforms,
  LAYER_COLOURS,
  type LayerUniforms,
} from "./layer-material";

export type AtlasPart = Readonly<{
  mesh: Mesh;
  layer: AtlasLayerId;
  system: OrganSystem;
  /** HRA organ-group key after `normaliseGroup` (`liver`); null on BodyParts3D. */
  group: string | null;
  /** The tagged node's name (the mesh's own, or its group's). */
  name: string;
  /** The node's `ontologyid` extra (`FMA:14487`, `UBERON:…`), when it has one. */
  ontologyId: string | null;
}>;

export type PreparedAtlas = Readonly<{
  root: Object3D;
  /**
   * Atlas box in its own frame. Height (y) is the whole scene's, skin included,
   * since the fit scales by it; x and z come from the kept parts only, so a
   * dropped part (HRA's placenta sits 12 cm in front of the skin) cannot pull
   * the bounding-box anchor forward.
   */
  box: Box3;
  parts: readonly AtlasPart[];
  presentLayers: ReadonlySet<AtlasLayerId>;
  /** Organ systems that actually have meshes, in first-seen order. */
  systems: readonly OrganSystem[];
  /** Systems with a mesh in any layer (skeleton and muscle included), first-seen order. */
  partSystems: readonly SystemId[];
  /** HRA organ groups that kept meshes, in first-seen order; empty on BodyParts3D. */
  groups: readonly AtlasGroup[];
  /** Each distinct layer, system and group once: what the UI needs without the meshes. */
  views: readonly PartView[];
  triangles: number;
  uniforms: Readonly<Record<AtlasLayerId, LayerUniforms>>;
}>;

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

/** GLTFLoader puts node extras on the node's object, which may be the mesh or its group. */
const taggedAncestor = (mesh: Mesh, root: Object3D): Object3D => {
  let node: Object3D | null = mesh;
  while (node && node !== root) {
    if (Object.keys(node.userData).length > 0) return node;
    node = node.parent;
  }
  return mesh;
};

const disposeMaterials = (material: Material | Material[]): void => {
  for (const item of Array.isArray(material) ? material : [material]) item.dispose();
};

/**
 * Bones from another source that join the atlas's skeleton layer: the s0859
 * ribcage on HRA female (`packages/anatomy/skeletons.ts`). Its meshes stand
 * in the atlas's frame, by their own root's placement if need be; the atlas groups they stand in for are
 * dropped.
 */
export type SkeletonSupplement = Readonly<{
  root: Object3D;
  /** The supplement node's group key (HRA style), or null to leave it out. */
  groupOf: (extras: Readonly<Record<string, unknown>>) => string | null;
  /** Normalised atlas group keys the supplement replaces. */
  replaces: ReadonlySet<string>;
}>;

type Placed = Readonly<{
  mesh: Mesh;
  layer: AtlasLayerId;
  system: OrganSystem;
  /** The raw group key, before `normaliseGroup`. */
  raw: string | null;
  name: string;
  ontologyId: unknown;
}>;

const meshesOf = (from: Object3D): Mesh[] => {
  const found: Mesh[] = [];
  from.traverse((object) => {
    if (isMesh(object)) found.push(object);
  });
  return found;
};

const drop = (mesh: Mesh): void => {
  mesh.removeFromParent();
  disposeObject3D(mesh);
};

/** The supplement's kept bones, moved under the atlas root; the rest is freed. */
const placeSupplement = (root: Object3D, supplement: SkeletonSupplement): Placed[] => {
  supplement.root.updateMatrixWorld(true);
  const placed: Placed[] = [];
  for (const mesh of meshesOf(supplement.root)) {
    const tagged = taggedAncestor(mesh, supplement.root);
    const raw = supplement.groupOf(tagged.userData);
    if (raw === null) {
      drop(mesh);
      continue;
    }
    // `attach` keeps the world placement: the supplement is in the atlas frame.
    root.attach(mesh);
    placed.push({
      mesh,
      layer: "skeleton",
      system: "musculoskeletal",
      raw,
      name: tagged.name,
      ontologyId: tagged.userData.term,
    });
  }
  disposeObject3D(supplement.root);
  return placed;
};

/**
 * Classifies every atlas mesh into a UI layer, drops the atlas skin and
 * donor-specific parts (disposed, not just hidden), computes the normals the
 * atlases ship without, and swaps in layer materials whose uniforms are shared
 * per layer so one write per frame drives the whole layer. A supplement's
 * bones join the skeleton layer the same way, with the same look and
 * highlight; the box stays the atlas's own, so the fit is the same with or
 * without them.
 */
export const prepareAtlas = (
  root: Object3D,
  entry: AtlasEntry,
  supplement: SkeletonSupplement | null = null,
): PreparedAtlas => {
  root.updateMatrixWorld(true);
  const whole = new Box3().setFromObject(root);
  const uniforms: Record<AtlasLayerId, LayerUniforms> = {
    muscle: createLayerUniforms(0),
    skeleton: createLayerUniforms(0),
    organs: createLayerUniforms(0),
  };

  const depthOnly = createDepthPrepassMaterial();

  const placed: Placed[] = [];
  for (const mesh of meshesOf(root)) {
    const tagged = taggedAncestor(mesh, root);
    const placement = classifyAtlasNode(entry.scheme, tagged.userData, tagged.name);
    if (placement.kind !== "layer") {
      drop(mesh);
      continue;
    }
    // Every part must light something when clicked: its HRA group, else a key
    // from its node name (HRA's `-` placeholder, or a system this app does not
    // know). A BodyParts3D part with a known system lights that system.
    const hraKey = entry.scheme === "hra" ? groupKey(tagged.userData, tagged.name) : null;
    const raw =
      hraKey ??
      (entry.scheme === "hra" || !isSystemId(placement.system)
        ? nameGroupKey(tagged.name)
        : null);
    placed.push({
      mesh,
      layer: placement.layer,
      system: placement.system,
      raw,
      name: tagged.name,
      ontologyId: tagged.userData.ontologyid,
    });
  }

  // Measured before the supplement replaces anything: the fit must not move.
  const kept = new Box3();
  for (const part of placed) kept.expandByObject(part.mesh);
  const box = kept.isEmpty()
    ? whole
    : new Box3(
        new Vector3(kept.min.x, whole.min.y, kept.min.z),
        new Vector3(kept.max.x, whole.max.y, kept.max.z),
      );

  const replaced = (part: Placed): boolean =>
    supplement !== null &&
    part.raw !== null &&
    supplement.replaces.has(normaliseGroup(part.raw));
  const atlasParts = placed.filter((part) => {
    if (!replaced(part)) return true;
    drop(part.mesh);
    return false;
  });
  const extraParts = supplement ? placeSupplement(root, supplement) : [];

  const parts: AtlasPart[] = [];
  const systems: OrganSystem[] = [];
  const groups: AtlasGroup[] = [];
  const partSystems: SystemId[] = [];
  let triangles = 0;
  for (const part of [...atlasParts, ...extraParts]) {
    const { mesh, layer, system, raw } = part;
    const geometry = mesh.geometry;
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    const previous = mesh.material;
    mesh.material = createLayerMaterial({
      colour: LAYER_COLOURS[layer === "organs" ? system : layer],
      vertexColors: geometry.getAttribute("color") !== undefined,
      uniforms: uniforms[layer],
    });
    disposeMaterials(previous);
    attachDepthPrepass(mesh, depthOnly);
    triangles += (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
    if (layer === "organs" && !systems.includes(system)) systems.push(system);
    if (isSystemId(system) && !partSystems.includes(system)) partSystems.push(system);
    const group = raw === null ? null : normaliseGroup(raw);
    if (raw !== null && group !== null && !groups.some((known) => known.key === group)) {
      groups.push({ key: group, label: groupLabel(raw) });
    }
    parts.push({
      mesh,
      layer,
      system,
      group,
      name: part.name,
      ontologyId:
        typeof part.ontologyId === "string" && part.ontologyId !== "-"
          ? part.ontologyId
          : null,
    });
  }

  const views = [
    ...new Map(
      parts.map((part) => [
        `${part.layer}|${part.system}|${part.group}`,
        { layer: part.layer, system: part.system, group: part.group },
      ]),
    ).values(),
  ];
  const presentLayers = new Set(
    ATLAS_LAYER_IDS.filter((layer) => parts.some((part) => part.layer === layer)),
  );
  return {
    root,
    box,
    parts,
    presentLayers,
    systems,
    partSystems,
    groups,
    views,
    triangles,
    uniforms,
  };
};
