import { describe, expect, test } from "bun:test";

import { ATLAS_IDS } from "@/packages/anatomy/manifest";

import {
  ATLAS_LOOKS,
  FAINT_PART_OPACITY,
  glassOrganMode,
  isGlassSheet,
  LIT_FAINT_OPACITY,
  lookOpacity,
  PLAIN_LOOK,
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
        expect(lookOpacity(look, part, false, false)).toBe(1);
      }
    }
    // One mesh per system: nothing turns to glass while a system is lit.
    expect(lookOpacity(ATLAS_LOOKS.bodyparts3d, colon, false, true)).toBe(1);
  });

  test("while something is lit, HRA male's organs not lit turn to glass, its bones do not", () => {
    expect(lookOpacity(male, kidney, true, true)).toBe(1);
    expect(lookOpacity(male, colon, false, true)).toBe(UNLIT_ORGAN_OPACITY);
    expect(glassOrganMode(male, colon, UNLIT_ORGAN_OPACITY, "solid")).toBe("fade");
    expect(lookOpacity(male, femur, false, true)).toBe(1);
  });

  test("taken apart, nothing turns to glass", () => {
    expect(lookOpacity(PLAIN_LOOK, colon, false, true)).toBe(1);
  });

  test("the female mammary glands and omentum are glass", () => {
    expect(female.faintGroups).toEqual(["mammarygland", "omentum"]);
    expect(lookOpacity(female, breast, false, false)).toBe(FAINT_PART_OPACITY);
    expect(lookOpacity(female, breast, true, true)).toBe(LIT_FAINT_OPACITY);
    expect(lookOpacity(female, uterus, false, false)).toBe(1);
  });

  test("while something is lit, the female organs not lit turn to glass", () => {
    expect(lookOpacity(female, uterus, true, true)).toBe(1);
    expect(lookOpacity(female, uterus, false, true)).toBe(UNLIT_ORGAN_OPACITY);
    expect(lookOpacity(female, breast, false, true)).toBe(
      Math.min(FAINT_PART_OPACITY, UNLIT_ORGAN_OPACITY),
    );
  });

  test("the female skeleton is a fainter ghost drawn over the scan", () => {
    expect(female.skeletonOverScan).toBe(true);
    expect(lookOpacity(female, femur, false, false)).toBe(female.skeletonOpacity);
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
