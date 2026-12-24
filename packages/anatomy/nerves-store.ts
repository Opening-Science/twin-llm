import "server-only";

import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { anatomyEnv } from "@/infrastructure/env";

import { NERVES, type NerveAtlasId } from "./nerves";
import { resolveAnatomyDir } from "./paths";

/** Only closed-set ids reach this, so there is no path traversal to guard. */
export const nervesFilePath = (dir: string, id: NerveAtlasId): string =>
  join(dir, NERVES[id].fileName);

/**
 * The nerve file's bytes, or null when it is not installed (absent, or not
 * exactly the pinned size), so the viewer falls back to the atlas alone.
 */
export const openNerves = async (
  id: NerveAtlasId,
): Promise<Uint8Array<ArrayBuffer> | null> => {
  const path = nervesFilePath(resolveAnatomyDir(anatomyEnv().dataDir, process.cwd()), id);
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size !== NERVES[id].bytes) return null;
    return new Uint8Array(await readFile(path));
  } catch {
    return null;
  }
};
