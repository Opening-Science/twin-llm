import { describe, expect, test } from "bun:test";

import {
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
    expect(skeletonApiUrl("hra-f")).toBe(`/api/anatomy/skeleton/hra-f?v=${v}`);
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
