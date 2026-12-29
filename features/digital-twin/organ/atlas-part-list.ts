import { classifyAtlasNode } from "@/packages/anatomy/atlas-nodes";
import { groupKey, nameGroupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { groupLabel } from "@/packages/anatomy/highlight";
import { type AtlasLayerId } from "@/packages/anatomy/layers";
import { type OrganSystem } from "@/packages/anatomy/systems";

/**
 * The parts of an HRA atlas file, read from the file's own list of nodes
 * without decoding a single mesh. An organ page is built from this list, so a
 * part the atlas has gets a page and one it lacks does not, with no table of
 * pages kept by hand.
 *
 * Each part is classified and keyed exactly as the viewer does it
 * (`prepare-atlas.ts`): the atlas skin and the hidden groups are left out, a
 * part's group is HRA's own key or, where HRA wrote the `-` placeholder, a key
 * made from the node's name. So the list names what the picture draws.
 *
 * Where a part lies is read from the same list: each mesh's bounds are written
 * beside it, so the middle of every part is known without its triangles.
 */

export type Side = "left" | "right";

/** A point in the atlas's own frame, in metres. */
export type Point = readonly [number, number, number];

export type AtlasPartEntry = Readonly<{
  /** The node's name in the file, e.g. `VH_F_renal_pelvis_R`. */
  name: string;
  /** The group key after `normaliseGroup`, e.g. `renalpelvis`. */
  group: string;
  /** A reader's name for the group, e.g. "Renal pelvis". */
  label: string;
  /** Which of a pair this is; null for a part that is not one of two. */
  side: Side | null;
  layer: AtlasLayerId;
  system: OrganSystem;
  ontologyId: string | null;
  /** The middle of the part's bounds; null where the file does not give them. */
  centre: Point | null;
}>;

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
/** The header (12 bytes) and the first chunk's own header (8 bytes). */
export const GLB_JSON_OFFSET = 20;

/**
 * How many bytes the JSON chunk of a GLB takes, from the file's first 20
 * bytes. Null when they are not the start of a GLB whose first chunk is JSON.
 */
export const glbJsonLength = (head: Uint8Array): number | null => {
  if (head.byteLength < GLB_JSON_OFFSET) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) return null;
  if (view.getUint32(16, true) !== JSON_CHUNK) return null;
  return view.getUint32(12, true);
};

type GltfNode = Readonly<{
  name?: unknown;
  mesh?: unknown;
  children?: unknown;
  extras?: unknown;
  translation?: unknown;
  rotation?: unknown;
  scale?: unknown;
  matrix?: unknown;
}>;

const numbers = (value: unknown, length: number): readonly number[] | null =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((one) => typeof one === "number" && Number.isFinite(one))
    ? (value as readonly number[])
    : null;

/** A point turned by a unit quaternion (x, y, z, w), as glTF writes a rotation. */
const turned = ([x, y, z]: Point, [qx, qy, qz, qw]: readonly number[]): Point => {
  // v + 2 q × (q × v + w v), with q the quaternion's vector part.
  const cx = qy! * z - qz! * y + qw! * x;
  const cy = qz! * x - qx! * z + qw! * y;
  const cz = qx! * y - qy! * x + qw! * z;
  return [
    x + 2 * (qy! * cz - qz! * cy),
    y + 2 * (qz! * cx - qx! * cz),
    z + 2 * (qx! * cy - qy! * cx),
  ];
};

/** A mesh-space point where its node puts it: scaled, turned, then moved. */
const placed = (point: Point, node: GltfNode): Point => {
  const matrix = numbers(node.matrix, 16);
  if (matrix) {
    const [x, y, z] = point;
    // glTF matrices are written column by column.
    return [0, 1, 2].map(
      (row) =>
        matrix[row]! * x +
        matrix[4 + row]! * y +
        matrix[8 + row]! * z +
        matrix[12 + row]!,
    ) as unknown as Point;
  }
  const scale = numbers(node.scale, 3) ?? [1, 1, 1];
  const move = numbers(node.translation, 3) ?? [0, 0, 0];
  const rotation = numbers(node.rotation, 4);
  const scaled: Point = [
    point[0] * scale[0]!,
    point[1] * scale[1]!,
    point[2] * scale[2]!,
  ];
  const [x, y, z] = rotation ? turned(scaled, rotation) : scaled;
  return [x + move[0]!, y + move[1]!, z + move[2]!];
};

/** The middle of a mesh's bounds, from the `min` and `max` its positions carry. */
const meshMiddle = (gltf: object, meshIndex: number): Point | null => {
  const { meshes, accessors } = gltf as { meshes?: unknown; accessors?: unknown };
  if (!Array.isArray(meshes) || !Array.isArray(accessors)) return null;
  const primitives: unknown = (meshes[meshIndex] as { primitives?: unknown } | undefined)
    ?.primitives;
  if (!Array.isArray(primitives)) return null;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const primitive of primitives as readonly {
    attributes?: { POSITION?: unknown };
  }[]) {
    const index = primitive?.attributes?.POSITION;
    const accessor = (typeof index === "number" ? accessors[index] : undefined) as
      { min?: unknown; max?: unknown } | undefined;
    const min = numbers(accessor?.min, 3);
    const max = numbers(accessor?.max, 3);
    if (!min || !max) return null;
    for (const axis of [0, 1, 2]) {
      low[axis] = Math.min(low[axis]!, min[axis]!);
      high[axis] = Math.max(high[axis]!, max[axis]!);
    }
  }
  return low.every(Number.isFinite)
    ? [(low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2, (low[2]! + high[2]!) / 2]
    : null;
};

type Extras = Readonly<Record<string, unknown>>;

const extrasOf = (node: GltfNode | undefined): Extras | null =>
  node && typeof node.extras === "object" && node.extras !== null
    ? (node.extras as Extras)
    : null;

/**
 * Which of a pair a part is. HRA writes the side as a word in the group key
 * (`#VHFLeftKidneyV1.1`) or in the node's name, as a word or one capital
 * letter (`VH_F_right_ureter`, `VH_F_minor_calyx_R_c`).
 */
export const sideOf = (rawGroup: string | null, nodeName: string): Side | null => {
  // A node may carry its group key as its own name (`#VHFLeftKidneyV1.1`).
  const keys = [rawGroup, nodeName.includes("_") ? null : nodeName];
  for (const key of keys) {
    const inKey = key ? /(Left|Right)/.exec(key)?.[1] : undefined;
    if (inKey) return inKey === "Left" ? "left" : "right";
  }
  for (const word of nodeName.split(/[_\s]+/)) {
    if (/^left$/i.test(word) || word === "L") return "left";
    if (/^right$/i.test(word) || word === "R") return "right";
  }
  return null;
};

/**
 * The parts an HRA atlas's JSON chunk lists, in file order. A mesh node
 * without extras of its own takes its parent's, as the loader's objects do.
 * Anything that is not a glTF document gives an empty list.
 *
 * A part's middle is given only for a node that stands directly in the scene,
 * as every node of the pinned atlases does: a nested node's place depends on
 * its parents, and no middle is better than a wrong one.
 */
export const atlasPartList = (gltf: unknown): readonly AtlasPartEntry[] => {
  const nodes: unknown =
    gltf && typeof gltf === "object" ? (gltf as { nodes?: unknown }).nodes : null;
  if (!Array.isArray(nodes)) return [];
  const list = nodes as readonly GltfNode[];
  const parentOf = new Map<number, number>();
  list.forEach((node, index) => {
    if (!Array.isArray(node?.children)) return;
    for (const child of node.children as readonly unknown[]) {
      if (typeof child === "number") parentOf.set(child, index);
    }
  });
  const tagged = (index: number): Readonly<{ extras: Extras; name: string }> => {
    const seen = new Set<number>();
    let at: number | undefined = index;
    while (at !== undefined && !seen.has(at)) {
      seen.add(at);
      const node: GltfNode | undefined = list[at];
      const extras = extrasOf(node);
      if (extras && Object.keys(extras).length > 0) {
        return { extras, name: typeof node?.name === "string" ? node.name : "" };
      }
      at = parentOf.get(at);
    }
    const own = list[index];
    return { extras: {}, name: typeof own?.name === "string" ? own.name : "" };
  };

  const parts: AtlasPartEntry[] = [];
  list.forEach((node, index) => {
    if (typeof node?.mesh !== "number") return;
    const { extras, name } = tagged(index);
    const placement = classifyAtlasNode("hra", extras, name);
    if (placement.kind !== "layer") return;
    const raw = groupKey(extras, name) ?? nameGroupKey(name);
    if (raw === null) return;
    const ontologyId = extras.ontologyid;
    const middle = parentOf.has(index) ? null : meshMiddle(gltf as object, node.mesh);
    parts.push({
      name,
      group: normaliseGroup(raw),
      label: groupLabel(raw),
      side: sideOf(raw, name),
      layer: placement.layer,
      system: placement.system,
      ontologyId:
        typeof ontologyId === "string" && ontologyId !== "-" ? ontologyId : null,
      centre: middle ? placed(middle, node) : null,
    });
  });
  return parts;
};
