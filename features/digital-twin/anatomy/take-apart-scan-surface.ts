import {
  BufferAttribute,
  BufferGeometry,
  type Material,
  Matrix4,
  type Mesh,
  type Object3D,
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
}>;

/** Whether `node` is shown below `root`, the root's own visibility aside (the slider hides it). */
const shownBelow = (root: Object3D, node: Object3D): boolean => {
  for (let at: Object3D | null = node; at && at !== root; at = at.parent) {
    if (!at.visible) return false;
  }
  return true;
};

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

  const count = meshes.reduce((n, m) => n + m.geometry.getAttribute("position").count, 0);
  const positions = new Float32Array(count * 3);
  const uvs = withUv ? new Float32Array(count * 2) : null;
  const colours = withColour ? new Float32Array(count * 3) : null;
  const indices: number[] = [];
  const point = new Vector3();
  const place = new Matrix4();
  let offset = 0;
  for (const mesh of meshes) {
    const source = mesh.geometry.getAttribute("position");
    place.multiplyMatrices(toAtlas, mesh.matrixWorld);
    for (let i = 0; i < source.count; i += 1) {
      // Posed: morph targets and, on a skinned scan, its bones.
      mesh.getVertexPosition(i, point).applyMatrix4(place);
      positions.set([point.x, point.y, point.z], (offset + i) * 3);
    }
    if (uvs) {
      const uv = mesh.geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i += 1)
        uvs.set([uv.getX(i), uv.getY(i)], (offset + i) * 2);
    }
    if (colours) {
      const colour = mesh.geometry.getAttribute("color");
      for (let i = 0; i < colour.count; i += 1)
        colours.set([colour.getX(i), colour.getY(i), colour.getZ(i)], (offset + i) * 3);
    }
    const index = mesh.geometry.index;
    if (index)
      for (let i = 0; i < index.count; i += 1) indices.push(index.getX(i) + offset);
    else for (let i = 0; i < source.count; i += 1) indices.push(i + offset);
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
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1));
  geometry.computeVertexNormals();
  return { geometry, map: withUv ? onlyMap : null, vertexColors: withColour };
};
