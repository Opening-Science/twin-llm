import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { disposeObject3D } from "../dispose-object";

/**
 * Parsed atlases kept for the next load of the same URL, so one file is not
 * downloaded and parsed twice. Your Day reads its vessels from BodyParts3D; when
 * the HRA atlas then fails, it falls back to BodyParts3D, and that fallback
 * takes the copy the vessels came from. Each is taken once; one nobody takes is
 * freed by `dropHeldAtlas`.
 */
const held = new Map<string, GLTF>();

/** Keeps a parsed atlas for the next `loadAtlasGltf(url)`, freeing any older one. */
export const holdAtlasGltf = (url: string, gltf: GLTF): void => {
  const previous = held.get(url);
  if (previous && previous !== gltf) disposeObject3D(previous.scene);
  held.set(url, gltf);
};

/** Frees the atlas held for `url`, if nobody has taken it. */
export const dropHeldAtlas = (url: string): void => {
  const gltf = held.get(url);
  if (!gltf) return;
  held.delete(url);
  disposeObject3D(gltf.scene);
};

/** Whether an atlas is held for `url` (tests). */
export const isAtlasHeld = (url: string): boolean => held.has(url);

/**
 * Loads an atlas GLB. The atlases are meshopt-compressed; three ships the
 * decoder, so it is imported on demand and only when someone first slides past
 * the scan. No new dependency, nothing loaded on a plain page view. A held
 * copy of the same URL is taken instead of loading again.
 *
 * `isCancelled`: checked after a microtask, so an effect React runs twice
 * (StrictMode: mount, cleanup, mount) loads once, and the run that stays
 * takes the held copy rather than the one that was cancelled.
 */
export const loadAtlasGltf = async (
  url: string,
  onProgress: (fraction: number | null) => void,
  isCancelled: () => boolean = () => false,
): Promise<GLTF> => {
  await Promise.resolve();
  if (isCancelled()) throw new DOMException("Atlas load cancelled", "AbortError");
  const ready = held.get(url);
  if (ready) {
    held.delete(url);
    onProgress(1);
    return ready;
  }
  const { MeshoptDecoder } =
    await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      resolve,
      (event) => onProgress(event.lengthComputable ? event.loaded / event.total : null),
      reject,
    );
  });
};
