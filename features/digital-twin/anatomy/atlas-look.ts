import { type AtlasLayerId } from "@/packages/anatomy/layers";
import { type AtlasId } from "@/packages/anatomy/manifest";
import { type OrganSystem } from "@/packages/anatomy/systems";

import { type BlendMode } from "./layer-material";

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
 *   when a system or group is lit, the organs not lit turn to glass. The lit
 *   organs keep their own colour, only brighter (`OWN_HUE` in
 *   `layer-material.ts`): against glass they already stand out, and a blue
 *   tint would hide which tissue is which.
 * - Glass organs overlap a lot in the HRA trunk (the gut folds over itself).
 *   Blended one over another they stack into a milky wash at close range, so
 *   the dimmed organs draw behind one shared depth pre-pass
 *   (`glassOrganMode`): each pixel shows only the front-most dimmed organ, over
 *   the solid lit ones. The two sheets stay plain glass on top of that
 *   (`GLASS_SHEET_ORDER`): in the shared pre-pass they would cut away
 *   everything behind them.
 *
 * HRA male shares the third answer alone: its kidneys and pancreas sit behind
 * the gut, so lit they could not be seen. Its lit organs keep the focus colour.
 * BodyParts3D, one mesh per system, keeps the plain look. Taken apart, both HRA
 * atlases take the plain look: their organs then stand alone, so the glass that
 * kept them readable in place is not needed, and every atlas reads the same,
 * the lit organ in the focus colour.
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
  /** Lit parts take the theme's focus colour, or keep their own colour, brighter. */
  litColour: "focus" | "own";
}>;

/** BodyParts3D's look; the HRA atlases take it too while the twin is apart (#935). */
export const PLAIN_LOOK: AtlasLook = {
  skeletonOverScan: false,
  skeletonOpacity: 1,
  faintGroups: [],
  dimUnlit: false,
  litColour: "focus",
};

export const ATLAS_LOOKS: Readonly<Record<AtlasId, AtlasLook>> = {
  bodyparts3d: PLAIN_LOOK,
  "hra-m": { ...PLAIN_LOOK, dimUnlit: true },
  "hra-f": {
    skeletonOverScan: true,
    skeletonOpacity: 0.55,
    faintGroups: ["mammarygland", "omentum"],
    dimUnlit: true,
    litColour: "own",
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

/** Whether a part is one of the look's see-through sheets (`faintGroups`). */
export const isGlassSheet = (look: AtlasLook, part: LookedPart): boolean =>
  part.layer === "organs" && part.group !== null && look.faintGroups.includes(part.group);

/**
 * How an organ the look turned to glass draws, given the mode the depth slider
 * asks for. A dimmed organ blends behind the dimmed organs' shared depth
 * pre-pass ("fade"), not freely ("blend"): they then never stack, and the
 * solid lit organs (drawn first, opaque) still show through. A sheet blends
 * freely on top of them. Any other part, or a layer already glass, keeps the
 * slider's mode.
 */
export const glassOrganMode = (
  look: AtlasLook,
  part: LookedPart,
  looked: number,
  base: BlendMode,
): BlendMode => {
  if (part.layer !== "organs" || looked >= 1 || base !== "solid") return base;
  return isGlassSheet(look, part) ? "blend" : "fade";
};
