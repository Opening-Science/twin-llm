import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  type Material,
  Matrix3,
  Matrix4,
  type Mesh,
  type Object3D,
  type Side,
  type SkinnedMesh,
  type Texture,
  Vector3,
} from "three";

/**
 * The Body figure while the twin is taken apart (#935): the open scan's own
 * surface, or, on the demo body, the demo body loaded afresh. A scan never
 * falls back to the demo body: without its surface the figure is left out.
 */
export type TakeApartSurfaceFrom = "demo" | "scan";

/** What the Body figure turned out to be, for the panel's line. */
export type TakeApartSurfaceShown = "demo" | "scan" | "scan-missing";

/** The scan's surface, copied into the atlas root's frame. */
export type ScanSurface = Readonly<{
  geometry: BufferGeometry;
  /** The scan's own texture, shared with it (never disposed here); null: plain. */
  map: Texture | null;
  /** True when the copy carries the scan's vertex colours instead of a texture. */
  vertexColors: boolean;
  /** DoubleSide when any of the scan's materials draws both sides. */
  side: Side;
}>;

/** Whether `node` is shown below `root`, the root's own visibility aside (the slider hides it). */
const shownBelow = (root: Object3D, node: Object3D): boolean => {
  for (let at: Object3D | null = node; at && at !== root; at = at.parent) {
    if (!at.visible) return false;
  }
  return true;
};

/** DoubleSide when any of a mesh's materials draws both sides. */
const sideOf = (material: Material | Material[]): Side =>
  (Array.isArray(material) ? material : [material]).some((m) => m.side === DoubleSide)
    ? DoubleSide
    : FrontSide;

const mapOf = (material: Material | Material[]): Texture | null => {
  const first = Array.isArray(material) ? material[0] : material;
  return (first as (Material & { map?: Texture | null }) | undefined)?.map ?? null;
};

/**
 * The scan's shown meshes, posed as they stand (a skinned scan through its
 * bones), copied into the atlas root's frame at their true size and shape:
 * nothing is squeezed to the atlas's box. Only the height moves, so the feet
 * stand on the atlas's floor line (`floorY`, the box's lowest point).
 *
 * The scan itself is only read: its geometry, materials and texture stay as
 * they are, so at 0 it shows exactly as before. Null when it has no mesh.
 */
export const scanSurfaceIn = (
  scanRoot: Object3D,
  atlasRoot: Object3D,
  floorY: number,
): ScanSurface | null => {
  scanRoot.updateWorldMatrix(true, true);
  atlasRoot.updateWorldMatrix(true, false);
  const toAtlas = new Matrix4().copy(atlasRoot.matrixWorld).invert();
  const meshes: Mesh[] = [];
  scanRoot.traverse((node) => {
    const mesh = node as Mesh;
    if (
      mesh.isMesh &&
      shownBelow(scanRoot, mesh) &&
      mesh.geometry.getAttribute("position")
    )
      meshes.push(mesh);
  });
  if (meshes.length === 0) return null;

  // One texture shared by every mesh keeps its picture; otherwise vertex
  // colours if every mesh has them; otherwise the plain surface.
  const maps = new Set(meshes.map((mesh) => mapOf(mesh.material)));
  const onlyMap = maps.size === 1 ? [...maps][0] : null;
  const withUv = onlyMap !== null && meshes.every((m) => m.geometry.getAttribute("uv"));
  const withColour =
    !withUv && meshes.every((m) => m.geometry.getAttribute("color") !== undefined);
  // The scan's own normals when every mesh has them and none is posed by
  // bones or morphs (those move the points, so the normals are made again).
  const withNormals = meshes.every(
    (m) =>
      m.geometry.getAttribute("normal") !== undefined &&
      !(m as SkinnedMesh).isSkinnedMesh &&
      Object.keys(m.geometry.morphAttributes).length === 0,
  );
  // Two-sided if any of the scan's materials is.
  const side = meshes.some((m) => sideOf(m.material) === DoubleSide)
    ? DoubleSide
    : FrontSide;

  // Sized in advance: a scan can have half a million triangles.
  const count = meshes.reduce((n, m) => n + m.geometry.getAttribute("position").count, 0);
  const indexCount = meshes.reduce(
    (n, m) => n + (m.geometry.index?.count ?? m.geometry.getAttribute("position").count),
    0,
  );
  const positions = new Float32Array(count * 3);
  const normals = withNormals ? new Float32Array(count * 3) : null;
  const uvs = withUv ? new Float32Array(count * 2) : null;
  const colours = withColour ? new Float32Array(count * 3) : null;
  const indices = new Uint32Array(indexCount);
  const point = new Vector3();
  const place = new Matrix4();
  const turn = new Matrix3();
  let offset = 0;
  let at = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const source = geometry.getAttribute("position");
    place.multiplyMatrices(toAtlas, mesh.matrixWorld);
    for (let i = 0; i < source.count; i += 1) {
      // Posed: morph targets and, on a skinned scan, its bones.
      mesh.getVertexPosition(i, point).applyMatrix4(place);
      positions[(offset + i) * 3] = point.x;
      positions[(offset + i) * 3 + 1] = point.y;
      positions[(offset + i) * 3 + 2] = point.z;
    }
    if (normals) {
      turn.getNormalMatrix(place);
      const normal = geometry.getAttribute("normal");
      for (let i = 0; i < normal.count; i += 1) {
        point.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
        normals[(offset + i) * 3] = point.x;
        normals[(offset + i) * 3 + 1] = point.y;
        normals[(offset + i) * 3 + 2] = point.z;
      }
    }
    if (uvs) {
      const uv = geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i += 1) {
        uvs[(offset + i) * 2] = uv.getX(i);
        uvs[(offset + i) * 2 + 1] = uv.getY(i);
      }
    }
    if (colours) {
      const colour = geometry.getAttribute("color");
      for (let i = 0; i < colour.count; i += 1) {
        colours[(offset + i) * 3] = colour.getX(i);
        colours[(offset + i) * 3 + 1] = colour.getY(i);
        colours[(offset + i) * 3 + 2] = colour.getZ(i);
      }
    }
    // A mirrored placement (negative determinant) turns the faces inside out:
    // each triangle's order is swapped so its front stays outside.
    const mirrored = place.determinant() < 0;
    const index = geometry.index;
    const n = index?.count ?? source.count;
    for (let k = 0; k < n; k += 3) {
      const a = (index ? index.getX(k) : k) + offset;
      const b = (index ? index.getX(k + 1) : k + 1) + offset;
      const c = (index ? index.getX(k + 2) : k + 2) + offset;
      indices[at] = a;
      indices[at + 1] = mirrored ? c : b;
      indices[at + 2] = mirrored ? b : c;
      at += 3;
    }
    offset += source.count;
  }

  let lowest = Infinity;
  for (let i = 1; i < positions.length; i += 3) lowest = Math.min(lowest, positions[i]);
  const lift = floorY - lowest;
  for (let i = 1; i < positions.length; i += 3) positions[i] += lift;

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  if (uvs) geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  if (colours) geometry.setAttribute("color", new BufferAttribute(colours, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  if (normals) geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  return { geometry, map: withUv ? onlyMap : null, vertexColors: withColour, side };
};
