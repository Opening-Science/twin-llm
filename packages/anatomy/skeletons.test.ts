import { describe, expect, test } from "bun:test";

import {
  CT_REFERENCE_SOURCE,
  ribcagePlacement,
  S0859_ATTRIBUTION,
  S0859_IN_HRA_FEMALE,
  S0859_PIN,
  skeletonApiUrl,
  skeletonFileName,
  skeletonGroupKey,
  skeletonNodeDrawn,
} from "./skeletons";

const bone = (name: string) => ({ name, system: "skeletal", term: "FMA:1" });

describe("s0859 skeleton pin", () => {
  test("is one file name and a SHA-256; the copies are named after it", () => {
    expect(S0859_PIN.sha256).toMatch(/^[0-9a-f]{64}$/);
    const v = S0859_PIN.sha256.slice(0, 16);
    expect(skeletonFileName("hra-f")).toBe(`s0859-${v}.hra-f.glb`);
    expect(skeletonFileName("anny-adult-f")).toBe(`anny-adult-f.s0859-${v}.fitted.glb`);
    expect(skeletonApiUrl("anny-adult-f")).toBe(
      `/api/anatomy/skeleton/anny-adult-f?v=${v}`,
    );
  });

  test("names the scan it was made from, as that scan's manifest does", () => {
    // The Scans page matches both against a scan before calling the view that scan in 3D.
    expect(CT_REFERENCE_SOURCE).toEqual({
      dataset: "TotalSegmentator small subset v2.0.1 (Zenodo 10047263)",
      subject: "s0859",
    });
    // The same case and dataset as the build's file and its licence line.
    expect(S0859_PIN.fileName.startsWith(`${CT_REFERENCE_SOURCE.subject}.`)).toBe(true);
    expect(S0859_ATTRIBUTION).toContain(`case ${CT_REFERENCE_SOURCE.subject} `);
    expect(S0859_ATTRIBUTION).toContain("v2.0.1");
    expect(S0859_ATTRIBUTION).toContain("zenodo.10047263");
  });
});

describe("where the ribcage goes in HRA female's frame", () => {
  test("the numbers belong to the pinned build: a new pin must be measured again", () => {
    expect<string>(S0859_IN_HRA_FEMALE.measuredOn).toBe(S0859_PIN.sha256);
  });

  test("scale and shift first, then ×1.2 left to right about the spine's midline", () => {
    const { scale, position } = ribcagePlacement();
    const at = (p: readonly [number, number, number]) =>
      p.map((value, axis) => value * scale[axis]! + position[axis]!);
    const { scale: s, shift, midlineX } = S0859_IN_HRA_FEMALE;
    // A bone on the midline stays on it; one beside it moves out by a fifth.
    const onMidline = (midlineX - shift[0]) / s;
    expect(at([onMidline, 0, 0])[0]).toBeCloseTo(midlineX, 9);
    expect(at([onMidline + 0.1, 0, 0])[0]).toBeCloseTo(midlineX + 0.1 * s * 1.2, 9);
    // Up and front keep the plain scale and shift.
    expect(at([0, 1, 0])[1]).toBeCloseTo(s + 0.3090753, 9);
    expect(at([0, 0, 1])[2]).toBeCloseTo(s - 0.0896901, 9);
  });
});

describe("skeletonGroupKey", () => {
  test("groups the bones by their label, HRA style", () => {
    expect(skeletonGroupKey(bone("left second rib"))).toBe("Ribs");
    expect(skeletonGroupKey(bone("right twelfth rib"))).toBe("Ribs");
    expect(skeletonGroupKey(bone("set of costal cartilages"))).toBe("CostalCartilages");
    expect(skeletonGroupKey(bone("sternum"))).toBe("Sternum");
    expect(skeletonGroupKey(bone("first lumbar vertebra"))).toBe("Vertebrae");
    expect(skeletonGroupKey(bone("sacrum"))).toBe("Pelvis");
    expect(skeletonGroupKey(bone("left hip bone"))).toBe("Pelvis");
  });

  test("never an organ or an unlabelled node", () => {
    expect(skeletonGroupKey({ name: "liver", system: "digestive" })).toBeNull();
    expect(skeletonGroupKey({ system: "skeletal" })).toBeNull();
    expect(skeletonGroupKey({})).toBeNull();
  });

  test("only the ribcage is drawn: HRA keeps its spine and pelvis", () => {
    expect(skeletonNodeDrawn(bone("left second rib"))).toBe(true);
    expect(skeletonNodeDrawn(bone("set of costal cartilages"))).toBe(true);
    expect(skeletonNodeDrawn(bone("sternum"))).toBe(true);
    expect(skeletonNodeDrawn(bone("fifth thoracic vertebra"))).toBe(false);
    expect(skeletonNodeDrawn(bone("sacrum"))).toBe(false);
    expect(skeletonNodeDrawn(bone("right hip bone"))).toBe(false);
  });
});
