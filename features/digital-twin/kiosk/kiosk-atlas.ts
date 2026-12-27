import { type AtlasId } from "@/packages/anatomy/manifest";

import { type KioskSex } from "./kiosk-twin";

/**
 * The kiosk's organs: the HuBMAP Human Reference Atlas for the body's sex, so
 * each beat lights its own organ (the liver alone, not the merged digestive
 * system of BodyParts3D).
 */
export const kioskAtlasFor = (sex: KioskSex): AtlasId =>
  sex === "female" ? "hra-f" : "hra-m";

/**
 * HRA's own vessels run only from the hips to the head, so on an HRA atlas
 * BodyParts3D's full network is fitted in, as in Your Day.
 */
export const kioskFullBodyVessels = (atlasId: AtlasId): boolean =>
  atlasId !== "bodyparts3d";

/**
 * The organs not lit stay more solid here than elsewhere (`UNLIT_ORGAN_OPACITY`):
 * on the kiosk's dark stage, seen from a distance, the body would vanish.
 */
export const KIOSK_UNLIT_OPACITY = 0.45;
