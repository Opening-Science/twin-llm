import "server-only";

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { anatomyEnv } from "@/infrastructure/env";

import { NO_SKELETON, skeletonFromAtlasJson, type SkeletonStatus } from "./open-skeleton";

/**
 * The open-anatomy skeleton named by ANATOMY_SKELETON_GLB, with atlas.json
 * beside it. Pinned like the atlases, but by ANATOMY_SKELETON_SHA256 rather
 * than a manifest, since it is a local build: a new build needs a new pin.
 * One check, `readSkeletonStatus`, decides for both the status and the GLB
 * route: when the pin is not set, the file is missing or its hash is not the
 * pin, or atlas.json is missing or unreadable, the CT skeleton is not shown
 * and both routes name the same problem.
 */
type Configured = Readonly<{ path: string; sha256: string | null }>;

const configured = (): Configured | null => {
  const { skeletonGlb, skeletonSha256: sha256 } = anatomyEnv();
  return skeletonGlb ? { path: skeletonGlb, sha256 } : null;
};

/** The configured pin, or null when no skeleton (or no pin) is configured. */
export const skeletonSha256 = (): string | null => configured()?.sha256 ?? null;

const sha256Of = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** The last hash, kept while the file's size and mtime stay the same. */
let lastHash: Readonly<{ key: string; sha256: string }> | null = null;

const readPinned = async (pin: Configured): Promise<Uint8Array<ArrayBuffer> | null> => {
  if (pin.sha256 === null) return null;
  try {
    const info = await stat(pin.path);
    if (!info.isFile() || info.size === 0) return null;
    const bytes = new Uint8Array(await readFile(pin.path));
    const sha256 = sha256Of(bytes);
    lastHash = { key: `${pin.path}:${info.size}:${info.mtimeMs}`, sha256 };
    if (sha256 === pin.sha256) return bytes;
    console.error("[anatomy] the skeleton GLB does not match ANATOMY_SKELETON_SHA256");
    return null;
  } catch {
    return null;
  }
};

/** The GLB's bytes when they hash to the pin; null when missing or not the pinned file. */
export const openSkeleton = async (): Promise<Uint8Array<ArrayBuffer> | null> => {
  const pin = configured();
  return pin ? readPinned(pin) : null;
};

/** Whether the configured skeleton is here and is the pinned file; rehashes only when it changed. */
const isPinned = async (pin: Configured): Promise<boolean> => {
  if (pin.sha256 === null) return false;
  try {
    const info = await stat(pin.path);
    if (!info.isFile() || info.size === 0) return false;
    const key = `${pin.path}:${info.size}:${info.mtimeMs}`;
    if (lastHash?.key === key) return lastHash.sha256 === pin.sha256;
    return (await readPinned(pin)) !== null;
  } catch {
    return false;
  }
};

/** The case id open-anatomy puts first in a file name: `s0086.skeleton.glb` → `s0086`. */
const caseFromFile = (path: string): string | null =>
  basename(path).split(".")[0] || null;

/**
 * What atlas.json says about the configured skeleton. Fails closed: no pin,
 * a file that is missing or not the pinned build, or a missing or unreadable
 * atlas.json means no CT skeleton and a named problem (`skeletonFromAtlasJson`).
 */
export const readSkeletonStatus = async (): Promise<SkeletonStatus> => {
  const pin = configured();
  if (!pin) return NO_SKELETON;
  if (pin.sha256 === null) {
    console.error("[anatomy] skeleton not shown: ANATOMY_SKELETON_SHA256 is not set");
    return { skeleton: null, problem: "pin-missing" };
  }
  if (!(await isPinned(pin))) return { skeleton: null, problem: "file" };
  const raw = await readFile(join(dirname(pin.path), "atlas.json"), "utf8").catch(
    () => null,
  );
  const status = skeletonFromAtlasJson(raw, caseFromFile(pin.path));
  if (status.problem !== null) {
    console.error(
      `[anatomy] skeleton not shown: ${status.problem} (atlas.json beside it)`,
    );
  }
  return status;
};
