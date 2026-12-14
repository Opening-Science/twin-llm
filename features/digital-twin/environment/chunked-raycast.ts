import {
  Box3,
  type BufferGeometry,
  type Intersection,
  MathUtils,
  Matrix4,
  type Mesh,
  type Object3D,
  Ray,
  type Raycaster,
  Vector3,
} from "three";

/**
 * Faster picks on large atlas meshes, with no new dependency. three.js tests
 * every triangle of a mesh whose bounds the ray meets: on the HRA atlas a ray
 * through the belly walks hundreds of thousands, ~55 ms a pick, which stalls a
 * click and every hover. Here each large mesh's triangles are cut into runs
 * of RUN_TRIANGLES in index order, each with its own box; a pick lets three's
 * own Mesh.raycast (which honours `drawRange`) test only the runs the ray
 * meets. Index order is spatially local in these meshes, so few runs are hit.
 */

export const RUN_TRIANGLES = 1024;
/** Meshes under this many triangles are raycast whole: runs would not pay. */
export const MIN_TRIANGLES = RUN_TRIANGLES * 4;

export type TriangleRun = Readonly<{ start: number; count: number; box: Box3 }>;

const runsByGeometry = new WeakMap<BufferGeometry, readonly TriangleRun[] | null>();

/** Index ranges of RUN_TRIANGLES triangles with their local boxes, or null for a small mesh. */
export const triangleRuns = (geometry: BufferGeometry): readonly TriangleRun[] | null => {
  const cached = runsByGeometry.get(geometry);
  if (cached !== undefined) return cached;
  const position = geometry.getAttribute("position");
  const index = geometry.index;
  const total = index ? index.count : (position?.count ?? 0);
  if (!position || position.itemSize < 3 || total < MIN_TRIANGLES * 3) {
    runsByGeometry.set(geometry, null);
    return null;
  }
  const runs: TriangleRun[] = [];
  const step = RUN_TRIANGLES * 3;
  // Read the stored numbers directly: the atlases keep positions quantised
  // (interleaved, normalised Int16), and three's per-vertex accessors made the
  // 715k-triangle vessel tree a 74 ms task. Denormalising keeps order, so a
  // run's box is found on the raw values and converted once.
  const interleaved = "isInterleavedBufferAttribute" in position;
  const values: ArrayLike<number> = interleaved ? position.data.array : position.array;
  const stride = interleaved ? position.data.stride : position.itemSize;
  const offset = interleaved ? position.offset : 0;
  const indices: ArrayLike<number> | null = index ? index.array : null;
  const real = (value: number) =>
    position.normalized
      ? MathUtils.denormalize(
          value,
          values as Parameters<typeof MathUtils.denormalize>[1],
        )
      : value;
  for (let start = 0; start < total; start += step) {
    const count = Math.min(step, total - start);
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = start; i < start + count; i += 1) {
      const at = (indices ? indices[i]! : i) * stride + offset;
      const x = values[at]!;
      const y = values[at + 1]!;
      const z = values[at + 2]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    runs.push({
      start,
      count,
      box: new Box3(
        new Vector3(real(minX), real(minY), real(minZ)),
        new Vector3(real(maxX), real(maxY), real(maxZ)),
      ),
    });
  }
  runsByGeometry.set(geometry, runs);
  return runs;
};

const isPlainMesh = (object: Object3D): object is Mesh =>
  (object as Mesh).isMesh === true &&
  !Array.isArray((object as Mesh).material) &&
  (object as Mesh).morphTargetInfluences === undefined &&
  (object as { isSkinnedMesh?: boolean }).isSkinnedMesh !== true;

const inverse = new Matrix4();
const localRay = new Ray();

/**
 * Same hits as `raycaster.intersectObjects(meshes, false)`, nearest first, but
 * a large plain mesh is tested run by run. Anything else (skinned, morphed,
 * multi-material, small) is raycast whole.
 */
export const intersectMeshes = (
  raycaster: Raycaster,
  meshes: readonly Mesh[],
): Intersection<Mesh>[] => {
  const hits: Intersection<Object3D>[] = [];
  for (const mesh of meshes) {
    if (!mesh.layers.test(raycaster.layers)) continue;
    const runs = isPlainMesh(mesh) ? triangleRuns(mesh.geometry) : null;
    if (!runs) {
      mesh.raycast(raycaster, hits);
      continue;
    }
    const geometry = mesh.geometry;
    inverse.copy(mesh.matrixWorld).invert();
    localRay.copy(raycaster.ray).applyMatrix4(inverse);
    const { start, count } = geometry.drawRange;
    try {
      for (const run of runs) {
        if (!localRay.intersectsBox(run.box)) continue;
        geometry.setDrawRange(run.start, run.count);
        mesh.raycast(raycaster, hits);
      }
    } finally {
      geometry.setDrawRange(start, count);
    }
  }
  return (hits as Intersection<Mesh>[]).sort((a, b) => a.distance - b.distance);
};

/**
 * Builds the runs for these meshes a few at a time when the page is idle, so
 * the first pick does not pay for them. Returns a cancel function.
 */
export const warmTriangleRuns = (meshes: readonly Mesh[]): (() => void) => {
  const queue = meshes.filter(isPlainMesh);
  // Safari has no requestIdleCallback: a short timeout stands in.
  const idle = (callback: IdleRequestCallback): number =>
    typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(callback)
      : window.setTimeout(
          () => callback({ didTimeout: true, timeRemaining: () => 8 }),
          16,
        );
  const cancelIdle = (id: number) =>
    typeof window.cancelIdleCallback === "function"
      ? window.cancelIdleCallback(id)
      : window.clearTimeout(id);
  let handle = 0;
  const step: IdleRequestCallback = (deadline) => {
    while (queue.length > 0 && deadline.timeRemaining() > 2)
      triangleRuns(queue.shift()!.geometry);
    if (queue.length > 0) handle = idle(step);
  };
  handle = idle(step);
  return () => cancelIdle(handle);
};
