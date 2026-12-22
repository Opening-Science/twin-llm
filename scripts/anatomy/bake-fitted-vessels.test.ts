import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Box3, Mesh, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import { ATLASES } from "../../packages/anatomy/manifest";

import { exportVessels, fittedVessels, sha256 } from "./bake-fitted-vessels";

/** The pinned atlases, when `bun run anatomy:fetch` has installed them here. */
const ATLAS_DIR = join(import.meta.dir, "../../data/anatomy");
const HRA_F = join(ATLAS_DIR, ATLASES["hra-f"].fileName);
const BODYPARTS3D = join(ATLAS_DIR, ATLASES.bodyparts3d.fileName);
const installed = existsSync(HRA_F) && existsSync(BODYPARTS3D);

const bytesOf = (path: string) => new Uint8Array(readFileSync(path));

const parse = async (bytes: Uint8Array): Promise<Object3D> => {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
    "",
  );
  return gltf.scene;
};

describe("the baked fitted vessels", () => {
  test.skipIf(!installed)(
    "hold the website's fitted vertices exactly, and bake to the same bytes twice",
    async () => {
      const vessels = await fittedVessels(bytesOf(HRA_F), bytesOf(BODYPARTS3D));
      const glb = await exportVessels(vessels);
      expect(sha256(await exportVessels(vessels))).toBe(sha256(glb));

      const meshes: Mesh[] = [];
      (await parse(glb)).traverse((node) => {
        if (node instanceof Mesh) meshes.push(node);
      });
      expect(meshes).toHaveLength(1);
      const [baked] = meshes;
      const read = (mesh: Mesh, name: string) =>
        Array.from(mesh.geometry.getAttribute(name).array);
      expect(read(baked!, "position")).toEqual(read(vessels, "position"));
      expect(Array.from(baked!.geometry.index!.array)).toEqual(
        Array.from(vessels.geometry.index!.array),
      );
    },
    120_000,
  );

  test.skipIf(!installed)(
    "lie inside HRA female, head to feet",
    async () => {
      const vessels = await fittedVessels(bytesOf(HRA_F), bytesOf(BODYPARTS3D));
      const atlas = new Box3().setFromObject(await parse(bytesOf(HRA_F)));
      const drawn = new Box3().setFromBufferAttribute(
        vessels.geometry.getAttribute("position") as never,
      );
      const height = atlas.getSize(new Vector3()).y;
      // Within 5% of the atlas's height on every side, and most of its height long.
      expect(drawn.min.y).toBeGreaterThan(atlas.min.y - 0.05 * height);
      expect(drawn.max.y).toBeLessThan(atlas.max.y + 0.05 * height);
      expect(drawn.getSize(new Vector3()).y).toBeGreaterThan(0.8 * height);
      expect(
        Math.abs(drawn.getCenter(new Vector3()).x - atlas.getCenter(new Vector3()).x),
      ).toBeLessThan(0.05 * height);
    },
    120_000,
  );
});
