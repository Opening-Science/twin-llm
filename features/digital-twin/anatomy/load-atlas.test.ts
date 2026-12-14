import { expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh } from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { dropHeldAtlas, holdAtlasGltf, isAtlasHeld, loadAtlasGltf } from "./load-atlas";

const URL = "/api/anatomy/atlas/bodyparts3d?v=test";

const parsed = () => {
  const geometry = new BoxGeometry();
  let disposed = false;
  geometry.addEventListener("dispose", () => {
    disposed = true;
  });
  const scene = new Group();
  scene.add(new Mesh(geometry));
  return { gltf: { scene } as unknown as GLTF, disposed: () => disposed };
};

test("a held atlas is taken by the next load of its URL, once, without loading again", async () => {
  const { gltf, disposed } = parsed();
  holdAtlasGltf(URL, gltf);
  const progress: (number | null)[] = [];
  expect(await loadAtlasGltf(URL, (fraction) => progress.push(fraction))).toBe(gltf);
  expect(progress).toEqual([1]);
  expect(isAtlasHeld(URL)).toBe(false);
  // Taken, so the owner's later drop frees nothing.
  dropHeldAtlas(URL);
  expect(disposed()).toBe(false);
});

test("a load cancelled at once leaves the held atlas for the run that stays", async () => {
  const { gltf } = parsed();
  holdAtlasGltf(URL, gltf);
  // StrictMode: the first run is cancelled before its microtask, the second is not.
  let cancelled = false;
  const first = loadAtlasGltf(
    URL,
    () => {},
    () => cancelled,
  );
  cancelled = true;
  const second = loadAtlasGltf(URL, () => {});
  expect(first).rejects.toThrow("Atlas load cancelled");
  expect(await second).toBe(gltf);
  expect(isAtlasHeld(URL)).toBe(false);
});

test("an atlas nobody takes is freed when dropped", () => {
  const { gltf, disposed } = parsed();
  holdAtlasGltf(URL, gltf);
  dropHeldAtlas(URL);
  expect(disposed()).toBe(true);
  expect(isAtlasHeld(URL)).toBe(false);
});

test("holding a newer copy frees the older one", () => {
  const older = parsed();
  const newer = parsed();
  holdAtlasGltf(URL, older.gltf);
  holdAtlasGltf(URL, newer.gltf);
  expect(older.disposed()).toBe(true);
  expect(newer.disposed()).toBe(false);
  dropHeldAtlas(URL);
});
