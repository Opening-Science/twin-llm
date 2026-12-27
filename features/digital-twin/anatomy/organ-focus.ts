import { type OrganSystem } from "@/packages/anatomy/systems";

import {
  type AtlasLook,
  glassOrganMode,
  type LookedPart,
  lookOpacity,
} from "./atlas-look";
import { type BlendMode } from "./layer-material";

export const FOCUS_ORGAN_OPACITY = 0.12;
export const FOCUS_VESSEL_OPACITY = 0.17;
export const FOCUS_HEART_OPACITY = 0.9;

export const organFocusOpacity = (
  part: Readonly<{ system: OrganSystem; group: string | null }>,
  enabled: boolean,
  mergedHeartWithoutMask: boolean,
): number => {
  if (!enabled) return 1;
  if (part.group === "heart") return FOCUS_HEART_OPACITY;
  if (part.system !== "cardiovascular") return FOCUS_ORGAN_OPACITY;
  return mergedHeartWithoutMask ? FOCUS_HEART_OPACITY : FOCUS_VESSEL_OPACITY;
};

/**
 * How an organ-layer part draws: under the heart focus (live heart rate, a
 * playing day, glucose) the other organs turn to glass so the heart and the
 * glucose particles show; otherwise the atlas look decides. Your Twin's
 * slider and its Body ↔ Organs sweep both draw organs through this.
 */
export const organPartLook = ({
  focus,
  look,
  part,
  lit,
  dim,
  base,
  mergedHeartWithoutMask,
}: Readonly<{
  focus: boolean;
  look: AtlasLook;
  part: LookedPart & Readonly<{ system: OrganSystem }>;
  lit: boolean;
  /** How far this part has turned to glass, 0 to 1 (`stepDim`). */
  dim: number;
  /** The mode the layer would draw in without the look or the focus. */
  base: BlendMode;
  mergedHeartWithoutMask: boolean;
}>): Readonly<{ opacity: number; mode: BlendMode; glucoseHeart: boolean }> => {
  const focusOrgan = focus && part.layer === "organs";
  if (focusOrgan) {
    // A shared depth prepass would hide the heart behind the other glass organs.
    return {
      opacity: organFocusOpacity(part, true, mergedHeartWithoutMask),
      mode: "blend",
      glucoseHeart: true,
    };
  }
  const looked = lookOpacity(look, part, lit, dim);
  return {
    opacity: looked,
    mode: glassOrganMode(look, part, looked, base),
    glucoseHeart: false,
  };
};
