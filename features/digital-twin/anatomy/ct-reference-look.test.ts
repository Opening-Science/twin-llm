import { describe, expect, test } from "bun:test";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

import {
  CT_TISSUES,
  ctSmoothingFor,
  ctTissueFor,
  smoothCtSteps,
} from "./ct-reference-look";

/** The signed volume of a closed indexed mesh, by the divergence theorem. */
const volume = (geometry: BufferGeometry): number => {
  const pos = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let sum = 0;
  const count = index ? index.count : pos.count;
  for (let i = 0; i < count; i += 3) {
    const at = (k: number) => (index ? index.getX(i + k) : i + k);
    a.fromBufferAttribute(pos, at(0));
    b.fromBufferAttribute(pos, at(1));
    c.fromBufferAttribute(pos, at(2));
    sum += a.dot(b.clone().cross(c)) / 6;
  }
  return sum;
};

/** A stepped (terraced) box, like a CT surface: a box with every vertex snapped to 1 cm slices. */
const terraced = () => {
  const box = new BoxGeometry(0.1, 0.1, 0.1, 10, 10, 10);
  const pos = box.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, Math.round(pos.getZ(i) * 100) / 100);
  }
  return box;
};

describe("CT reference look: tissues as refine.py picks them", () => {
  test("bones, cartilage and each organ", () => {
    expect(ctTissueFor("rib left 5", "skeletal")).toBe(CT_TISSUES.bone);
    expect(ctTissueFor("costal cartilages", "skeletal")).toBe(CT_TISSUES.cartilage);
    expect(ctTissueFor("heart", "cardiovascular")).toBe(CT_TISSUES.heart);
    expect(ctTissueFor("aorta", "cardiovascular")).toBe(CT_TISSUES.artery);
    expect(ctTissueFor("inferior vena cava", "cardiovascular")).toBe(CT_TISSUES.vein);
    expect(ctTissueFor("left kidney", "urinary")).toBe(CT_TISSUES.kidney);
    expect(ctTissueFor("liver", "digestive")).toBe(CT_TISSUES.liver);
    expect(ctTissueFor("spleen", "lymphoid")).toBe(CT_TISSUES.spleen);
  });

  test("an organ it has no colour for takes the stomach's, as in refine.py", () => {
    expect(ctTissueFor("duodenum", "digestive")).toBe(CT_TISSUES.stomach);
  });

  test("organs are smoothed more than bones", () => {
    expect(ctSmoothingFor("digestive")).toBeGreaterThan(ctSmoothingFor("skeletal"));
  });
});

describe("smoothCtSteps: the slice steps softened, volume kept", () => {
  test("keeps the volume within 3 percent", () => {
    const before = terraced();
    const welded = smoothCtSteps(before, 0);
    expect(welded).toBe(before);
    const after = smoothCtSteps(before, 12);
    const v0 = 0.1 ** 3;
    expect(Math.abs(volume(after) - v0) / v0).toBeLessThan(0.03);
  });

  test("welds split vertices, so the surface is smoothed whole, and adds normals", () => {
    const after = smoothCtSteps(terraced(), 2);
    expect(after.getIndex()).not.toBeNull();
    expect(after.getAttribute("normal")).toBeDefined();
    // A BoxGeometry has its corners split per face; welded, a 10x10x10 box has 602.
    expect(after.getAttribute("position").count).toBe(602);
  });

  test("a mesh without triangles is left as it is", () => {
    const empty = new BufferGeometry();
    empty.setAttribute("position", new Float32BufferAttribute([], 3));
    expect(smoothCtSteps(empty, 4).getAttribute("position").count).toBe(0);
  });
});
