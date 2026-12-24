import { type Object3D } from "three";

import { type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import { type AtlasId } from "@/packages/anatomy/manifest";
import {
  HRA_GROUPS_REPLACED,
  isSkeletonFrame,
  SKELETON_ATLAS,
  SKELETON_FRAMES,
  skeletonApiUrl,
  skeletonGroupKey,
  skeletonNodeDrawn,
  type SkeletonFrame,
} from "@/packages/anatomy/skeletons";

import { type BodySex } from "./atlas-sex";
import { type SkeletonSupplement } from "./prepare-atlas";

/**
 * When a female body shows HRA female, the s0859 ribcage joins its skeleton
 * layer (docs/anatomy.md, "Female skeleton"). Pure: which copy to load, or
 * null to load none, so the body looks exactly as before.
 */
export type SkeletonInstalled = Readonly<Record<SkeletonFrame, boolean>>;

const NONE: SkeletonInstalled = Object.freeze(
  Object.fromEntries(SKELETON_FRAMES.map((frame) => [frame, false])) as Record<
    SkeletonFrame,
    boolean
  >,
);

/** Which placed copies are made here; none for an older or odd status. */
export const parseSkeletonStatus = (value: unknown): SkeletonInstalled => {
  const rows: unknown =
    value && typeof value === "object"
      ? (value as { skeletons?: unknown }).skeletons
      : null;
  if (!Array.isArray(rows)) return NONE;
  const installed: Record<SkeletonFrame, boolean> = { ...NONE };
  for (const row of rows as readonly unknown[]) {
    if (!row || typeof row !== "object") continue;
    const { id, installed: present } = row as { id?: unknown; installed?: unknown };
    if (isSkeletonFrame(id) && present === true) installed[id] = true;
  }
  return installed;
};

/**
 * The copy to load: only on a female body with HRA female shown. The Blender
 * fit ("Fit atlas to body") needs the copy placed on that rigged body, the
 * usual fit the copy in HRA female's own frame. Male bodies and bodies of
 * unknown sex (scans) never get it.
 */
export const skeletonUrlFor = (
  context: Readonly<{
    atlasId: AtlasId;
    sex: BodySex | null;
    fittedBody: DemoBodyId | null;
    installed: SkeletonInstalled | null;
  }>,
): string | null => {
  const { atlasId, sex, fittedBody, installed } = context;
  if (atlasId !== SKELETON_ATLAS || sex !== "female" || installed === null) return null;
  const frame: SkeletonFrame | null =
    fittedBody === null ? "hra-f" : isSkeletonFrame(fittedBody) ? fittedBody : null;
  return frame !== null && installed[frame] ? skeletonApiUrl(frame) : null;
};

/** The s0859 ribcage as a supplement to HRA female's skeleton layer (`prepareAtlas`). */
export const femaleSkeletonSupplement = (root: Object3D): SkeletonSupplement => ({
  root,
  groupOf: (extras) => (skeletonNodeDrawn(extras) ? skeletonGroupKey(extras) : null),
  replaces: HRA_GROUPS_REPLACED,
});
