import "server-only";

import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { anatomyEnv } from "@/infrastructure/env";

import { BRAINS, type BrainAtlasId } from "./brain";
import { resolveAnatomyDir } from "./paths";

/** Only closed-set ids reach this, so there is no path traversal to guard. */
export const brainFilePath = (dir: string, id: BrainAtlasId): string =>
  join(dir, BRAINS[id].fileName);

/**
 * The brain region file's bytes, or null when it is not installed (absent, or
 * not exactly the pinned size), so a page keeps the atlas's one-piece brain.
 */
export const openBrain = async (
  id: BrainAtlasId,
): Promise<Uint8Array<ArrayBuffer> | null> => {
  const path = brainFilePath(resolveAnatomyDir(anatomyEnv().dataDir, process.cwd()), id);
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size !== BRAINS[id].bytes) return null;
    return new Uint8Array(await readFile(path));
  } catch {
    return null;
  }
};
