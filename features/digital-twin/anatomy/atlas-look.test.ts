import { describe, expect, test } from "bun:test";

import { ATLAS_IDS } from "@/packages/anatomy/manifest";

import {
  ATLAS_LOOKS,
  DIM_SECONDS,
  FAINT_PART_OPACITY,
  glassOrganMode,
  isGlassSheet,
  LIT_FAINT_OPACITY,
  lookFor,
  lookOpacity,
  PLAIN_LOOK,
  stepDim,
  UNLIT_ORGAN_OPACITY,
} from "./atlas-look";

const female = ATLAS_LOOKS["hra-f"];
const male = ATLAS_LOOKS["hra-m"];
const breast = {
  layer: "organs",
  system: "reproductive",
  group: "mammarygland",
} as const;
const uterus = { layer: "organs", system: "reproductive", group: "uterus" } as const;
const kidney = { layer: "organs", system: "endocrine", group: "kidney" } as const;
const colon = { layer: "organs", system: "digestive", group: "colon" } as const;
const femur = { layer: "skeleton", system: "musculoskeletal", group: "knee" } as const;

describe("atlas look", () => {
  test("the male atlases draw plainly until something is lit", () => {
    for (const id of ATLAS_IDS.filter((atlas) => atlas !== "hra-f")) {
      const look = ATLAS_LOOKS[id];
      expect(look.skeletonOverScan).toBe(false);
      expect(look.faintGroups).toEqual([]);
      expect(look.litColour).toBe("focus");
      for (const part of [breast, uterus, femur]) {
        expect(lookOpacity(look, part, false, 0)).toBe(1);
      }
    }
    // One mesh per system: nothing turns to glass while a system is lit.
    expect(lookOpacity(ATLAS_LOOKS.bodyparts3d, colon, false, 1)).toBe(1);
  });

  test("while something is lit, HRA male's organs not lit turn to glass, its bones do not", () => {
    expect(lookOpacity(male, kidney, true, 1)).toBe(1);
    expect(lookOpacity(male, colon, false, 1)).toBe(UNLIT_ORGAN_OPACITY);
    expect(glassOrganMode(male, colon, UNLIT_ORGAN_OPACITY, "solid")).toBe("fade");
    expect(lookOpacity(male, femur, false, 1)).toBe(1);
  });

  test("the organs not lit fade to glass and back, never past either end", () => {
    const step = { lit: false, hidden: false, reduced: false, delta: DIM_SECONDS / 4 };
    const down = stepDim({ ...step, dim: 0, anyLit: true });
    expect(down).toBeCloseTo(0.25);
    expect(lookOpacity(male, colon, false, 0.5)).toBeCloseTo(
      (1 + UNLIT_ORGAN_OPACITY) / 2,
    );
    expect(lookOpacity(male, kidney, true, 0.5)).toBe(1);
    expect(stepDim({ ...step, dim: 1, anyLit: false })).toBeCloseTo(0.75);
    expect(stepDim({ ...step, dim: 0.9, anyLit: true })).toBe(1);
    expect(stepDim({ ...step, dim: 0.1, anyLit: false })).toBe(0);
    // The first frame after a rest carries a long delta, and still fades.
    expect(stepDim({ ...step, dim: 1, anyLit: false, delta: 20 })).toBeGreaterThan(0.5);
  });

  test("from one organ to the next, the new one is solid at once and the last one fades", () => {
    const step = { anyLit: true, hidden: false, reduced: false, delta: DIM_SECONDS / 4 };
    expect(stepDim({ ...step, dim: 0.6, lit: true })).toBe(0);
    expect(stepDim({ ...step, dim: 0, lit: false })).toBeCloseTo(0.25);
    // Pressed on quickly, an organ goes on from where it is.
    expect(stepDim({ ...step, dim: 0.6, lit: false })).toBeCloseTo(0.85);
  });

  test("they turn at once with reduced motion, and while no organ shows", () => {
    for (const now of [
      { lit: false, hidden: true, reduced: false },
      { lit: false, hidden: false, reduced: true },
    ]) {
      expect(stepDim({ ...now, dim: 0, anyLit: true, delta: 0.016 })).toBe(1);
      expect(stepDim({ ...now, dim: 1, anyLit: false, delta: 0.016 })).toBe(0);
    }
  });

  test("a screen may dim less, but not where the look dims nothing", () => {
    expect(lookFor("hra-m")).toBe(male);
    expect(lookFor("hra-m", 0.45)).toEqual({ ...male, unlitOpacity: 0.45 });
    expect(lookFor("bodyparts3d", 0.45)).toBe(ATLAS_LOOKS.bodyparts3d);
  });

  test("taken apart, nothing turns to glass", () => {
    expect(lookOpacity(PLAIN_LOOK, colon, false, 1)).toBe(1);
  });

  test("the female mammary glands and omentum are glass", () => {
    expect(female.faintGroups).toEqual(["mammarygland", "omentum"]);
    expect(lookOpacity(female, breast, false, 0)).toBe(FAINT_PART_OPACITY);
    expect(lookOpacity(female, breast, true, 1)).toBe(LIT_FAINT_OPACITY);
    expect(lookOpacity(female, uterus, false, 0)).toBe(1);
  });

  test("while something is lit, the female organs not lit turn to glass", () => {
    expect(lookOpacity(female, uterus, true, 1)).toBe(1);
    expect(lookOpacity(female, uterus, false, 1)).toBe(UNLIT_ORGAN_OPACITY);
    expect(lookOpacity(female, breast, false, 1)).toBe(
      Math.min(FAINT_PART_OPACITY, UNLIT_ORGAN_OPACITY),
    );
  });

  test("the female skeleton is a fainter ghost drawn over the scan", () => {
    expect(female.skeletonOverScan).toBe(true);
    expect(lookOpacity(female, femur, false, 0)).toBe(female.skeletonOpacity);
    expect(female.skeletonOpacity).toBeLessThan(1);
  });

  test("the female lit organs keep their own colour", () => {
    expect(female.litColour).toBe("own");
  });

  test("a dimmed organ blends behind the shared glass pre-pass, a sheet on top", () => {
    expect(glassOrganMode(female, uterus, UNLIT_ORGAN_OPACITY, "solid")).toBe("fade");
    expect(glassOrganMode(female, breast, FAINT_PART_OPACITY, "solid")).toBe("blend");
    expect(isGlassSheet(female, breast)).toBe(true);
    expect(isGlassSheet(female, uterus)).toBe(false);
    expect(glassOrganMode(female, uterus, 1, "solid")).toBe("solid");
    // The slider's own glass modes, and other layers, are left alone.
    expect(glassOrganMode(female, uterus, UNLIT_ORGAN_OPACITY, "rim")).toBe("rim");
    expect(glassOrganMode(female, femur, female.skeletonOpacity, "solid")).toBe("solid");
  });
});
