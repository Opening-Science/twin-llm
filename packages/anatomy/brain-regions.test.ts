import { describe, expect, test } from "bun:test";

import {
  BRAIN_AREAS,
  BRAIN_REGIONS,
  brainRegionOf,
  UNSURE_REGIONS,
  type BrainAreaId,
} from "./brain-regions";

const keysOf = (area: BrainAreaId) =>
  [...BRAIN_REGIONS].filter(([, region]) => region.area === area).map(([key]) => key);

describe("the brain's regions", () => {
  test("every region of the file is in one area, and every area has regions", () => {
    // 283 parts in the file: 141 regions on each side, and the optic chiasm.
    expect(BRAIN_REGIONS.size + UNSURE_REGIONS.size).toBe(141);
    for (const key of UNSURE_REGIONS.keys()) expect(BRAIN_REGIONS.has(key)).toBe(false);
    const areas = Object.keys(BRAIN_AREAS) as BrainAreaId[];
    expect(areas.flatMap(keysOf)).toHaveLength(133);
    for (const area of areas) expect(keysOf(area).length).toBeGreaterThan(0);
  });

  test("no two regions share a name, and none shows the file's spelling", () => {
    const names = [...BRAIN_REGIONS.values()].map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).not.toMatch(/_|HTH|FuGt|^ingulo/);
  });

  test("the outside of the brain is its four lobes, cerebellum and brainstem", () => {
    expect(Object.values(BRAIN_AREAS).slice(0, 6)).toEqual([
      "Frontal lobe",
      "Parietal lobe",
      "Temporal lobe",
      "Occipital lobe",
      "Cerebellum",
      "Brainstem",
    ]);
    expect(brainRegionOf("Allen_primary_motor_cortex_L")?.area).toBe("frontal-lobe");
    expect(brainRegionOf("Allen_postcentral_gyrus_L")?.area).toBe("parietal-lobe");
    expect(brainRegionOf("Allen_cuneus_R")?.area).toBe("occipital-lobe");
    expect(brainRegionOf("Allen_precuneus_R")?.area).toBe("parietal-lobe");
  });

  test("a region whose name says too little goes where it lies", () => {
    expect(brainRegionOf("Allen_lateral_nucleus_L")).toEqual({
      key: "lateral_nucleus",
      area: "amygdala",
      name: "Lateral nucleus of the amygdala",
      side: "right",
    });
    expect(brainRegionOf("Allen_midline_nuclear_complex_R")?.area).toBe("thalamus");
    expect(brainRegionOf("Allen_hypothalamus_R")?.area).toBe("hypothalamus");
  });

  test("the side is the body's, which is the other one than the file's letter", () => {
    expect(brainRegionOf("Allen_cuneus_L")?.side).toBe("right");
    expect(brainRegionOf("Allen_cuneus_R")?.side).toBe("left");
  });

  test("a region that does not lie where its name says is drawn without a name", () => {
    expect(brainRegionOf("Allen_frontal_pole_L")).toEqual({
      key: "frontal_pole",
      side: "right",
      area: null,
      name: null,
    });
    expect(brainRegionOf("Allen_frontomarginal_gyrus_R")?.area).toBe("temporal-lobe");
    // On the inner side of the frontal lobe, far in front of the other ventricles.
    expect(brainRegionOf("Allen_atrium_of_lateral_ventricle_R")?.area).toBe(
      "frontal-lobe",
    );
    for (const key of UNSURE_REGIONS.keys()) {
      expect(brainRegionOf(`Allen_${key}_L`)?.name).toBeNull();
    }
  });

  test("a piece named after a whole part is only the rest of it", () => {
    for (const key of ["thalamus", "hypothalamus", "amygdaloid_complex"]) {
      const { area, name } = BRAIN_REGIONS.get(key)!;
      expect(name).toStartWith("Rest of the ");
      const others = [...BRAIN_REGIONS.values()].filter((other) => other.area === area);
      expect(others.length).toBeGreaterThan(1);
    }
  });

  test("a group, the optic chiasm or an unknown name is no region", () => {
    for (const name of [
      "Allen_brain",
      "Allen_brain_hemisphere_L",
      "Allen_hippocampus_L",
      "VH_F_optic_chiasm",
      "Allen_cuneus",
      "",
    ]) {
      expect(brainRegionOf(name)).toBeNull();
    }
  });
});
