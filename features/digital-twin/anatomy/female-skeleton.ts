import { type Object3D } from "three";

import { type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import { type AtlasId } from "@/packages/anatomy/manifest";
import {
  HRA_GROUPS_REPLACED,
  isSkeletonFrame,
  ribcagePlacement,
  skeletonVersion,
  SKELETON_ATLAS,
  SKELETON_FRAMES,
  skeletonApiUrl,
  skeletonGroupKey,
  skeletonNodeDrawn,
  type SkeletonFrame,
} from "@/packages/anatomy/skeletons";

import { type BodySex } from "./atlas-sex";
import { ctReferenceUrl } from "./ct-reference";
import { type SkeletonSupplement } from "./prepare-atlas";

/**
 * When a female body shows HRA female, the s0859 ribcage joins its skeleton
 * layer (docs/anatomy.md, "Female skeleton"). Which file to load, or null to
 * load none, so the body looks exactly as before; and where its bones go.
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
 * The file to load: only on a female body with HRA female shown. The usual fit
 * takes the pinned build itself, at the CT reference view's address, so the
 * browser downloads it once for both; `femaleSkeletonSupplement` places it.
 * "Fit atlas to body" needs the copy Blender placed on that rigged body. Male
 * bodies and bodies of unknown sex (scans) never get it.
 */
export const skeletonUrlFor = (
  context: Readonly<{
    atlasId: AtlasId;
    sex: BodySex | null;
    fittedBody: DemoBodyId | null;
    installed: SkeletonInstalled | null;
    /** The pinned build is here (the status's `ctReference`). */
    source: boolean;
  }>,
): string | null => {
  const { atlasId, sex, fittedBody, installed, source } = context;
  if (atlasId !== SKELETON_ATLAS || sex !== "female") return null;
  if (fittedBody === null) return source ? ctReferenceUrl(skeletonVersion()) : null;
  return isSkeletonFrame(fittedBody) && installed?.[fittedBody]
    ? skeletonApiUrl(fittedBody)
    : null;
};

/**
 * The s0859 ribcage as a supplement to HRA female's skeleton layer
 * (`prepareAtlas`). `placed`: whether the file's bones already stand in the
 * atlas's frame (Blender's copy); the pinned build is placed here, its root
 * moved so that every bone lands in HRA female's frame.
 */
export const femaleSkeletonSupplement = (
  root: Object3D,
  placed: boolean,
): SkeletonSupplement => {
  if (!placed) {
    const { scale, position } = ribcagePlacement();
    root.scale.set(...scale);
    root.position.set(...position);
    root.updateMatrixWorld(true);
  }
  return {
    root,
    groupOf: (extras) => (skeletonNodeDrawn(extras) ? skeletonGroupKey(extras) : null),
    replaces: HRA_GROUPS_REPLACED,
  };
};
