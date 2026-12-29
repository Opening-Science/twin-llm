import { describe, expect, test } from "bun:test";

import { ORGAN_GLASS, organGlassUniforms, organScale } from "./organ-glass";

describe("an organ drawn as glass", () => {
  test("is fully faded, keeps a third of a facing surface and a firm outline", () => {
    const uniforms = organGlassUniforms("#9b80cf");
    expect(uniforms.uLayerFade.value).toBe(1);
    expect(uniforms.uLayerAlpha.value).toBe(1);
    expect(uniforms.uGlassFloor.value).toBe(ORGAN_GLASS.floor);
    expect(uniforms.uRimPeak.value).toBe(ORGAN_GLASS.peak);
  });

  test("glows in its own colour, not the focus blue", () => {
    const { r, g, b } = organGlassUniforms("#ff0000").uRimColor.value;
    expect(r).toBeGreaterThan(0);
    expect(g).toBe(0);
    expect(b).toBe(0);
  });
});

describe("organScale", () => {
  test("draws any organ one metre across", () => {
    expect(organScale(0.12) * 0.12).toBeCloseTo(1);
    expect(organScale(1.7) * 1.7).toBeCloseTo(1);
  });

  test("leaves an empty or broken size alone", () => {
    expect(organScale(0)).toBe(1);
    expect(organScale(Number.NaN)).toBe(1);
    expect(organScale(Number.POSITIVE_INFINITY)).toBe(1);
  });
});
