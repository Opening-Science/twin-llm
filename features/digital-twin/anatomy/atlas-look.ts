import { type AtlasLayerId } from "@/packages/anatomy/layers";
import { type AtlasId } from "@/packages/anatomy/manifest";
import { type OrganSystem } from "@/packages/anatomy/systems";

/**
 * How an atlas is styled at the Organs view, beyond the shared tissue colours.
 * Styling only: no mesh is moved, scaled or replaced.
 *
 * BodyParts3D reads clearly as it is: a faint skeleton, plain organs, thin
 * vessels. The HRA female atlas does not (#1048), for three reasons this
 * table answers:
 *
 * - Its bones are large closed shells (femur, pelvis). Their depth pre-pass
 *   hides the scan's glass behind them, so the ghost skeleton reads as dark,
 *   heavy shapes. Drawn after the scan's glass instead, they stay a faint rim.
 * - The mammary glands and the omentum are sheets in front of the chest and
 *   the belly. Solid, they hide the heart, lungs, gut and pelvis; here they are
 *   glass, and the viewer can hide them outright.
 * - Small organs (uterus, ovaries, tubes) sit behind the bladder and gut, so
 *   when a system or group is lit, the organs not lit turn to glass.
 *
 * The male atlases keep the plain look; their entries change nothing.
 */
export type AtlasLook = Readonly<{
  /** The fully faded skeleton draws after the scan's glass, as a rim only. */
  skeletonOverScan: boolean;
  /** How opaque the glass skeleton draws; below 1 its large shells stay faint. */
  skeletonOpacity: number;
  /** HRA groups drawn as glass, and offered as a part to hide. */
  faintGroups: readonly string[];
  /** While something is lit, organs not lit are glass. */
  dimUnlit: boolean;
}>;

const PLAIN: AtlasLook = {
  skeletonOverScan: false,
  skeletonOpacity: 1,
  faintGroups: [],
  dimUnlit: false,
};

export const ATLAS_LOOKS: Readonly<Record<AtlasId, AtlasLook>> = {
  bodyparts3d: PLAIN,
  "hra-m": PLAIN,
  "hra-f": {
    skeletonOverScan: true,
    skeletonOpacity: 0.55,
    faintGroups: ["mammarygland", "omentum"],
    dimUnlit: true,
  },
};

/** Opacity of a faint group: present, but the organs behind it read through. */
export const FAINT_PART_OPACITY = 0.18;
/** Opacity of a faint group while it is lit. */
export const LIT_FAINT_OPACITY = 0.5;
/** Opacity of an organ not lit while something else is. */
export const UNLIT_ORGAN_OPACITY = 0.22;

export type LookedPart = Readonly<{
  layer: AtlasLayerId;
  system: OrganSystem;
  group: string | null;
}>;

/**
 * How opaque a part draws under this look, on top of the depth slider's mix:
 * 1 is the plain part. Only a layer drawn as glass shows it, so a solid
 * skeleton (the Skeleton stop) is unchanged. Muscle keeps the plain look.
 */
export const lookOpacity = (
  look: AtlasLook,
  part: LookedPart,
  lit: boolean,
  anyLit: boolean,
): number => {
  if (part.layer === "skeleton") return look.skeletonOpacity;
  if (part.layer !== "organs") return 1;
  const faint = part.group !== null && look.faintGroups.includes(part.group);
  // A lit sheet shows, but still lets the organs behind it read.
  if (lit) return faint ? LIT_FAINT_OPACITY : 1;
  const dimmed = look.dimUnlit && anyLit ? UNLIT_ORGAN_OPACITY : 1;
  return Math.min(faint ? FAINT_PART_OPACITY : 1, dimmed);
};
