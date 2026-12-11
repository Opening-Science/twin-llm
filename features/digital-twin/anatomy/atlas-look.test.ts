import { describe, expect, test } from "bun:test";

import { ATLAS_IDS } from "@/packages/anatomy/manifest";

import {
  ATLAS_LOOKS,
  FAINT_PART_OPACITY,
  LIT_FAINT_OPACITY,
  lookOpacity,
  UNLIT_ORGAN_OPACITY,
} from "./atlas-look";

const female = ATLAS_LOOKS["hra-f"];
const breast = {
  layer: "organs",
  system: "reproductive",
  group: "mammarygland",
} as const;
const uterus = { layer: "organs", system: "reproductive", group: "uterus" } as const;
const femur = { layer: "skeleton", system: "musculoskeletal", group: "knee" } as const;

describe("atlas look", () => {
  test("the male atlases keep the plain look", () => {
    for (const id of ATLAS_IDS.filter((atlas) => atlas !== "hra-f")) {
      const look = ATLAS_LOOKS[id];
      expect(look.skeletonOverScan).toBe(false);
      expect(look.faintGroups).toEqual([]);
      for (const part of [breast, uterus, femur]) {
        expect(lookOpacity(look, part, false, true)).toBe(1);
      }
    }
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
});
