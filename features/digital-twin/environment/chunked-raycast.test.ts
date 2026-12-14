import { expect, test } from "bun:test";
import {
  BoxGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  SphereGeometry,
  Vector3,
} from "three";

import { intersectMeshes, MIN_TRIANGLES, triangleRuns } from "./chunked-raycast";

const material = new MeshBasicMaterial();

/** A wavy sheet of 2 × 96 × 96 triangles, folded so rays can hit it more than once. */
const sheet = () => {
  const geometry = new PlaneGeometry(2, 2, 96, 96);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1)
    position.setZ(
      i,
      0.2 * Math.sin(position.getX(i) * 6) * Math.cos(position.getY(i) * 5),
    );
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const mesh = new Mesh(geometry, material);
  mesh.position.set(0.1, -0.2, 0);
  mesh.rotation.set(0.3, 0.2, 0);
  mesh.updateMatrixWorld(true);
  return mesh;
};

const summary = (hits: readonly { distance: number; faceIndex?: number | null }[]) =>
  hits.map(({ distance, faceIndex }) => [Number(distance.toFixed(9)), faceIndex]);

test("the same hits as three's own raycast, nearest first", () => {
  const big = sheet();
  const ball = new Mesh(new SphereGeometry(0.3, 8, 6), material);
  ball.position.set(0.2, 0.1, -0.5);
  ball.updateMatrixWorld(true);
  expect(triangleRuns(big.geometry)?.length).toBeGreaterThan(1);
  const raycaster = new Raycaster();
  for (let i = 0; i < 60; i += 1) {
    const origin = new Vector3(Math.sin(i) * 0.9, Math.cos(i * 1.7) * 0.9, 3);
    raycaster.set(origin, new Vector3(Math.sin(i * 0.3) * 0.1, 0.05, -1).normalize());
    expect(summary(intersectMeshes(raycaster, [big, ball]))).toEqual(
      summary(raycaster.intersectObjects([big, ball], false)),
    );
  }
});

test("quantised positions (interleaved, normalised Int16, as the atlases store them) match too", () => {
  const source = sheet();
  const plain = source.geometry.getAttribute("position");
  // x, y, z and a pad, as meshopt writes them; the mesh scale undoes the quantising.
  const packed = new Int16Array(plain.count * 4);
  for (let i = 0; i < plain.count; i += 1) {
    packed[i * 4] = Math.round((plain.getX(i) / 1.5) * 32767);
    packed[i * 4 + 1] = Math.round((plain.getY(i) / 1.5) * 32767);
    packed[i * 4 + 2] = Math.round((plain.getZ(i) / 1.5) * 32767);
  }
  const geometry = source.geometry.clone();
  geometry.setAttribute(
    "position",
    new InterleavedBufferAttribute(new InterleavedBuffer(packed, 4), 3, 0, true),
  );
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const quantised = new Mesh(geometry, material);
  quantised.scale.setScalar(1.5);
  quantised.rotation.copy(source.rotation);
  quantised.updateMatrixWorld(true);
  const runs = triangleRuns(geometry)!;
  // Each run's box holds every vertex it covers.
  const point = new Vector3();
  const position = geometry.getAttribute("position");
  for (const run of runs.slice(0, 3))
    for (let i = run.start; i < run.start + run.count; i += 1)
      expect(
        run.box
          .clone()
          .expandByScalar(1e-9)
          .containsPoint(point.fromBufferAttribute(position, geometry.index!.getX(i))),
      ).toBe(true);
  const raycaster = new Raycaster();
  for (let i = 0; i < 40; i += 1) {
    raycaster.set(
      new Vector3(Math.sin(i) * 1.2, Math.cos(i * 1.3) * 1.2, 4),
      new Vector3(0, 0, -1),
    );
    expect(summary(intersectMeshes(raycaster, [quantised]))).toEqual(
      summary(raycaster.intersectObjects([quantised], false)),
    );
  }
});

test("the draw range is left as it was", () => {
  const big = sheet();
  big.geometry.setDrawRange(6, 600);
  const raycaster = new Raycaster(new Vector3(0, 0, 3), new Vector3(0, 0, -1));
  intersectMeshes(raycaster, [big]);
  expect(big.geometry.drawRange).toEqual({ start: 6, count: 600 });
});

test("small meshes are raycast whole, and a miss is empty", () => {
  const small = new BoxGeometry();
  expect(small.index!.count / 3).toBeLessThan(MIN_TRIANGLES);
  expect(triangleRuns(small)).toBeNull();
  const raycaster = new Raycaster(new Vector3(9, 9, 3), new Vector3(0, 0, -1));
  expect(intersectMeshes(raycaster, [sheet(), new Mesh(small, material)])).toEqual([]);
});
