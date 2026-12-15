import { join, resolve } from "node:path";

import { DEMO_BODIES, type DemoBodyId } from "./demo-bodies";
import { EFFECTS, type EffectId } from "./effects";
import { FITTED_ATLASES } from "./fitted-atlases";
import { ATLASES, type AtlasId } from "./manifest";
import { RIGGED_BODIES } from "./rigged-bodies";
import { S0859_PIN, skeletonFileName, type SkeletonFrame } from "./skeletons";

/**
 * Where the fetched atlases live. Shared by the fetch script (which reads the
 * env directly) and the server store (which reads it through anatomyEnv()), so
 * both always agree on the same file.
 */
export const DEFAULT_ANATOMY_DIR = join("data", "anatomy");

export const resolveAnatomyDir = (
  envValue: string | null | undefined,
  cwd: string,
): string => resolve(cwd, envValue || DEFAULT_ANATOMY_DIR);

/** Only closed-set ids reach this, so there is no path traversal to guard. */
export const atlasFilePath = (dir: string, id: AtlasId): string =>
  join(dir, ATLASES[id].fileName);

/** Demo bodies live next to the atlases; same closed-set guarantee. */
export const demoBodyFilePath = (dir: string, id: DemoBodyId): string =>
  join(dir, DEMO_BODIES[id].fileName);

/** Rigged demo bodies are baked into the same dir; same closed-set guarantee. */
export const riggedBodyFilePath = (dir: string, id: DemoBodyId): string =>
  join(dir, RIGGED_BODIES[id].fileName);

/** Anatomy effects are fetched into the same dir; same closed-set guarantee. */
export const effectFilePath = (dir: string, id: EffectId): string =>
  join(dir, EFFECTS[id].fileName);

/** Where Blender's fitted atlases and their quantised copies go, inside the anatomy dir. */
export const FITTED_DIR_NAME = "fitted";

/** The quantised fitted atlas the app serves; same closed-set guarantee. */
export const fittedAtlasFilePath = (
  dir: string,
  bodyId: DemoBodyId,
  atlasId: AtlasId,
): string => join(dir, FITTED_DIR_NAME, FITTED_ATLASES[bodyId][atlasId].fileName);

/** The pinned s0859 build, copied or fetched into the anatomy dir. */
export const skeletonSourcePath = (dir: string): string => join(dir, S0859_PIN.fileName);

/** A placed copy of the s0859 bones; same closed-set guarantee. */
export const skeletonFilePath = (dir: string, frame: SkeletonFrame): string =>
  join(dir, FITTED_DIR_NAME, skeletonFileName(frame));
