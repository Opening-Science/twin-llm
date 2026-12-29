import { Color } from "three";

import { createLayerUniforms, type LayerUniforms } from "../anatomy/layer-material";

/**
 * How an organ draws when parts lie inside it (a kidney over its calyces): as
 * glass, so the inner parts show through it, with its outline kept. A face
 * turned to the reader keeps a third of its colour; the outline stays nearly
 * solid; the rim glows faintly in the organ's own colour, never the focus blue.
 */
export const ORGAN_GLASS = { floor: 0.3, peak: 0.85, rim: 0.25 } as const;

export const organGlassUniforms = (colour: string): LayerUniforms => {
  const uniforms = createLayerUniforms(ORGAN_GLASS.floor);
  Object.assign(uniforms.uLayerFade, { value: 1 });
  Object.assign(uniforms.uRimPeak, { value: ORGAN_GLASS.peak });
  uniforms.uRimColor.value.copy(new Color(colour).multiplyScalar(ORGAN_GLASS.rim));
  return uniforms;
};

/**
 * The scale that draws an organ one metre across, whatever its real size: the
 * shared camera fit and zoom limits are made for a body, so a 12 cm kidney and
 * the whole vessel tree both fill the picture the same way.
 */
export const organScale = (largestSideM: number): number =>
  largestSideM > 0 && Number.isFinite(largestSideM) ? 1 / largestSideM : 1;
