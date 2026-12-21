import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";

import { prepareAtlas } from "../anatomy/prepare-atlas";
import { organAtlasBox, yourDayRegionPose, type YourDayRegion } from "./your-day-camera";

const current = { target: new Vector3(), offset: new Vector3(0, 0, 3), zoomScale: 1 };
const body = new Box3(new Vector3(-0.3, 0, -0.15), new Vector3(0.3, 1.8, 0.15));

test("a region is framed at the centre of its own meshes", () => {
  const heart = new Box3(new Vector3(0.1, 1.3, 0), new Vector3(0.2, 1.42, 0.1));
  const pose = yourDayRegionPose(current, body, "heart", heart);
  expect(pose.target.toArray()).toEqual(heart.getCenter(new Vector3()).toArray());
  expect(pose.zoomScale).toBe(4);
});

test("without a mesh for the region, the body fractions stay as the fallback", () => {
  const fallback = yourDayRegionPose(current, body, "pancreas");
  expect(yourDayRegionPose(current, body, "pancreas", null).target).toEqual(
    fallback.target,
  );
  expect(yourDayRegionPose(current, body, "pancreas", new Box3()).target).toEqual(
    fallback.target,
  );
  expect(body.containsPoint(fallback.target)).toBe(true);
});

test("the organ box is read in the atlas's own frame, however the atlas is placed", () => {
  const root = new Group();
  const heart = new Mesh(new BoxGeometry(0.1, 0.12, 0.1), new MeshStandardMaterial());
  heart.position.set(0.05, 1.35, 0.04);
  heart.userData = { anatomical_structure_of: "#VHMHeart" };
  heart.name = "VH_M_heart";
  root.add(heart);
  const atlas = prepareAtlas(root, ATLASES["hra-m"]);
  // As AnatomyLayers places it after a scan handoff: z-up, scaled, moved.
  const placed = new Group();
  placed.add(atlas.root);
  placed.rotation.x = Math.PI / 2;
  placed.scale.setScalar(1.1);
  placed.position.set(2, -1, 0.5);
  const centre = organAtlasBox(atlas, "heart")?.getCenter(new Vector3());
  expect(centre?.x).toBeCloseTo(0.05);
  expect(centre?.y).toBeCloseTo(1.35);
  expect(centre?.z).toBeCloseTo(0.04);
  expect(organAtlasBox(atlas, "pancreas")).toBeNull();
});

/** The pinned atlases, when `bun run anatomy:fetch` has installed them here. */
const ATLAS_DIR = join(import.meta.dir, "../../../data/anatomy");

const loadPinned = async (id: AtlasId): Promise<Object3D> => {
  const bytes = readFileSync(join(ATLAS_DIR, ATLASES[id].fileName));
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  return gltf.scene;
};

const REGIONS: readonly YourDayRegion[] = ["heart", "pancreas"];

describe("the installed atlases frame the heart and pancreas", () => {
  for (const id of ["hra-m", "hra-f"] as const) {
    const installed = existsSync(join(ATLAS_DIR, ATLASES[id].fileName));
    test.skipIf(!installed)(
      `${id}: inside the organ's own box`,
      async () => {
        const atlas = prepareAtlas(await loadPinned(id), ATLASES[id]);
        for (const region of REGIONS) {
          const organ = organAtlasBox(atlas, region);
          expect(organ).not.toBeNull();
          const { target } = yourDayRegionPose(current, atlas.box, region, organ);
          expect(organ!.containsPoint(target)).toBe(true);
        }
        // The heart sits above the pancreas.
        const heart = organAtlasBox(atlas, "heart")!.getCenter(new Vector3());
        const pancreas = organAtlasBox(atlas, "pancreas")!.getCenter(new Vector3());
        expect(heart.y).toBeGreaterThan(pancreas.y);
        // The hra-m fractions miss the female pancreas: why the mesh decides.
        if (id === "hra-f")
          expect(
            organAtlasBox(atlas, "pancreas")!.containsPoint(
              yourDayRegionPose(current, atlas.box, "pancreas").target,
            ),
          ).toBe(false);
      },
      60_000,
    );
  }

  test.skipIf(!existsSync(join(ATLAS_DIR, ATLASES.bodyparts3d.fileName)))(
    "bodyparts3d: no organ node, so the fractions",
    async () => {
      const atlas = prepareAtlas(await loadPinned("bodyparts3d"), ATLASES.bodyparts3d);
      for (const region of REGIONS) {
        expect(organAtlasBox(atlas, region)).toBeNull();
        const { target } = yourDayRegionPose(current, atlas.box, region, null);
        expect(atlas.box.containsPoint(target)).toBe(true);
      }
    },
    60_000,
  );
});
