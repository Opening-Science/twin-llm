import "server-only";

import { open, stat } from "node:fs/promises";

import { anatomyEnv } from "@/infrastructure/env";
import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";
import { atlasFilePath, resolveAnatomyDir } from "@/packages/anatomy/paths";

import {
  atlasPartList,
  GLB_JSON_OFFSET,
  glbJsonLength,
  type AtlasPartEntry,
} from "./atlas-part-list";

/** The JSON chunk of a pinned atlas is under 1 MB; anything far larger is not one. */
const MAX_JSON_BYTES = 8 * 1024 * 1024;

const cache = new Map<string, readonly AtlasPartEntry[]>();

/**
 * The parts of an installed atlas, read from the start of its file: the list of
 * nodes only, never the meshes, so a page costs a small read and not the whole
 * 15 MB. Kept per file size and modified time. Null when the atlas is not
 * installed at its pinned size, or its file does not read as a GLB.
 *
 * The atlases are public reference anatomy (CC BY 4.0); this reads no person's
 * data.
 */
export const readAtlasParts = async (
  id: AtlasId,
): Promise<readonly AtlasPartEntry[] | null> => {
  const path = atlasFilePath(resolveAnatomyDir(anatomyEnv().dataDir, process.cwd()), id);
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size !== ATLASES[id].bytes) return null;
    const key = `${id}:${info.size}:${info.mtimeMs}`;
    const known = cache.get(key);
    if (known) return known;
    const file = await open(path, "r");
    try {
      const head = new Uint8Array(GLB_JSON_OFFSET);
      await file.read(head, 0, GLB_JSON_OFFSET, 0);
      const length = glbJsonLength(head);
      if (length === null || length > MAX_JSON_BYTES) return null;
      const json = new Uint8Array(length);
      await file.read(json, 0, length, GLB_JSON_OFFSET);
      const parts = atlasPartList(JSON.parse(new TextDecoder().decode(json)) as unknown);
      cache.set(key, parts);
      return parts;
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
};
