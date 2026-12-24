import "server-only";

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

import { anatomyEnv } from "@/infrastructure/env";

import { DEMO_BODIES, type DemoBodyId } from "./demo-bodies";
import { EFFECTS, type EffectId } from "./effects";
import {
  fittedAtlasEntry,
  splitFittedAtlasId,
  type FittedAtlasId,
} from "./fitted-atlases";
import { ATLASES, type AtlasId } from "./manifest";
import {
  atlasFilePath,
  demoBodyFilePath,
  effectFilePath,
  fittedAtlasFilePath,
  resolveAnatomyDir,
  riggedBodyFilePath,
  skeletonFilePath,
  skeletonSourcePath,
} from "./paths";
import { RIGGED_BODIES } from "./rigged-bodies";
import { S0859_PIN, type SkeletonFrame } from "./skeletons";

const anatomyDir = (): string => resolveAnatomyDir(anatomyEnv().dataDir, process.cwd());

/** Installed means present at exactly the pinned size; a partial file is not. */
const statPinned = async (path: string, bytes: number): Promise<boolean> => {
  try {
    const info = await stat(path);
    return info.isFile() && info.size === bytes;
  } catch {
    return false;
  }
};

/** The file's bytes, or null when it is not installed. */
const openPinned = async (
  path: string,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> => {
  if (!(await statPinned(path, bytes))) return null;
  try {
    return new Uint8Array(await readFile(path));
  } catch {
    return null;
  }
};

export const statAtlas = (id: AtlasId): Promise<boolean> =>
  statPinned(atlasFilePath(anatomyDir(), id), ATLASES[id].bytes);

/** The atlas bytes, or null when it is not installed. */
export const openAtlas = (id: AtlasId): Promise<Uint8Array<ArrayBuffer> | null> =>
  openPinned(atlasFilePath(anatomyDir(), id), ATLASES[id].bytes);

/** The demo body's bytes, or null when it is not installed. */
/** An anatomy effect fetched by `bun run anatomy:fetch`, or null when it is not installed. */
export const openEffect = (id: EffectId): Promise<Uint8Array<ArrayBuffer> | null> =>
  openPinned(effectFilePath(anatomyDir(), id), EFFECTS[id].bytes);

export const openDemoBody = (id: DemoBodyId): Promise<Uint8Array<ArrayBuffer> | null> =>
  openPinned(demoBodyFilePath(anatomyDir(), id), DEMO_BODIES[id].bytes);

/** Whether the rigged variant of a demo body has been baked and matches its pin size. */
export const statRiggedBody = (id: DemoBodyId): Promise<boolean> =>
  statPinned(riggedBodyFilePath(anatomyDir(), id), RIGGED_BODIES[id].bytes);

/** The rigged demo body's bytes, or null when it is not installed. */
export const openRiggedBody = (id: DemoBodyId): Promise<Uint8Array<ArrayBuffer> | null> =>
  openPinned(riggedBodyFilePath(anatomyDir(), id), RIGGED_BODIES[id].bytes);

const fittedPath = (id: FittedAtlasId): string => {
  const { bodyId, atlasId } = splitFittedAtlasId(id);
  return fittedAtlasFilePath(anatomyDir(), bodyId, atlasId);
};

/** Whether the quantised fitted atlas has been made here and matches its pin size. */
export const statFittedAtlas = (id: FittedAtlasId): Promise<boolean> =>
  statPinned(fittedPath(id), fittedAtlasEntry(id).bytes);

/** The fitted atlas's bytes, or null when it is not installed. */
export const openFittedAtlas = (
  id: FittedAtlasId,
): Promise<Uint8Array<ArrayBuffer> | null> =>
  openPinned(fittedPath(id), fittedAtlasEntry(id).bytes);

/**
 * A placed copy of the s0859 bones is installed when `blender:fit-skeleton`
 * has written it for the pinned build: its name carries the pin, and it is
 * written whole (`.partial`, then renamed), so a present file is complete.
 */
export const statSkeleton = async (frame: SkeletonFrame): Promise<boolean> => {
  try {
    const info = await stat(skeletonFilePath(anatomyDir(), frame));
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
};

/** The placed copy's bytes, or null when it is not installed. */
export const openSkeleton = async (
  frame: SkeletonFrame,
): Promise<Uint8Array<ArrayBuffer> | null> => {
  if (!(await statSkeleton(frame))) return null;
  try {
    return new Uint8Array(await readFile(skeletonFilePath(anatomyDir(), frame)));
  } catch {
    return null;
  }
};

/**
 * The pinned s0859 build itself, unplaced, for the CT reference view: it is
 * installed when its bytes match the pin (`anatomy:fetch --skeleton s0859`
 * checks the same). The verdict is kept per size and modified time, so the
 * file is hashed once, not on every status call or request.
 */
let ctReferenceCheck: { key: string; ok: boolean } | null = null;

const ctReferenceKey = async (path: string): Promise<string | null> => {
  try {
    const info = await stat(path);
    return info.isFile() && info.size > 0 ? `${info.size}:${info.mtimeMs}` : null;
  } catch {
    return null;
  }
};

/** The pinned build's bytes, or null when it is missing or not the pinned build. */
export const openCtReference = async (): Promise<Uint8Array<ArrayBuffer> | null> => {
  const path = skeletonSourcePath(anatomyDir());
  const key = await ctReferenceKey(path);
  if (key === null) return null;
  if (ctReferenceCheck?.key === key && !ctReferenceCheck.ok) return null;
  try {
    const bytes = new Uint8Array(await readFile(path));
    if (ctReferenceCheck?.key !== key) {
      const sha = createHash("sha256").update(bytes).digest("hex");
      ctReferenceCheck = { key, ok: sha === S0859_PIN.sha256 };
    }
    return ctReferenceCheck.ok ? bytes : null;
  } catch {
    return null;
  }
};

export const statCtReference = async (): Promise<boolean> => {
  const key = await ctReferenceKey(skeletonSourcePath(anatomyDir()));
  if (key === null) return false;
  if (ctReferenceCheck?.key === key) return ctReferenceCheck.ok;
  return (await openCtReference()) !== null;
};
