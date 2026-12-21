import { describe, expect, test } from "bun:test";
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Plane,
  Vector3,
} from "three";

import { CT_TISSUES } from "./ct-reference-look";
import { ctReferenceUrl, ctSweepHeight, prepareCtReference } from "./ct-reference";

/** Two parts in the build's frame: a heart high and in front, a vertebra behind it. */
const build = () => {
  const root = new Group();
  const part = (name: string, system: string, at: [number, number, number]) => {
    const node = new Mesh(
      new BoxGeometry(0.1, 0.1, 0.1, 2, 2, 2),
      new MeshStandardMaterial(),
    );
    node.userData = { term: "x", name, system };
    node.position.set(...at);
    root.add(node);
    return node;
  };
  part("heart", "cardiovascular", [0, 0.5, 0.1]);
  part("vertebra T8", "skeletal", [0, 0.5, -0.1]);
  return root;
};

describe("prepareCtReference: the s0859 build readied for its own view", () => {
  test("each part gets its tissue, and parts of one tissue share a material", () => {
    const root = build();
    const { parts } = prepareCtReference(root, []);
    expect(parts).toBe(2);
    const names = root.children.map(
      (child) => ((child as Mesh).material as { name: string }).name,
    );
    expect(names).toEqual([`ct-${CT_TISSUES.heart.key}`, `ct-${CT_TISSUES.bone.key}`]);
  });

  test("turns +Y up, +Z front into +Z up, -Y front, standing centred on the floor", () => {
    const root = build();
    const { heart } = prepareCtReference(root, []);
    const box = new Box3().setFromObject(root);
    expect(box.min.z).toBeCloseTo(0, 5);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 5);
    expect((box.min.y + box.max.y) / 2).toBeCloseTo(0, 5);
    const heartAt = new Box3().setFromObject(heart ?? root).getCenter(new Vector3());
    const spine = new Box3()
      .setFromObject(root.children[1] ?? root)
      .getCenter(new Vector3());
    // The heart is in front of the spine: towards -Y, where the camera looks from.
    expect(heartAt.y).toBeLessThan(spine.y);
  });

  test("every material clips against the sweep's plane", () => {
    const root = build();
    const plane = new Plane(new Vector3(0, 0, 1), 0);
    prepareCtReference(root, [plane]);
    const material = (root.children[0] as Mesh).material as { clippingPlanes: Plane[] };
    expect(material.clippingPlanes).toEqual([plane]);
  });

  test("the URL carries the pin's version", () => {
    expect(ctReferenceUrl("a3722c56d12a7f15")).toBe(
      "/api/anatomy/reference?v=a3722c56d12a7f15",
    );
  });
});

describe("ctSweepHeight: the line runs from above the top to below the floor", () => {
  const box = new Box3(new Vector3(-1, -1, 0), new Vector3(1, 1, 1));
  test("starts above everything and ends below everything", () => {
    expect(ctSweepHeight(box, 0)).toBeGreaterThan(1);
    expect(ctSweepHeight(box, 1)).toBeLessThan(0);
    expect(ctSweepHeight(box, 2)).toBe(ctSweepHeight(box, 1));
  });
  test("moves down all the way", () => {
    expect(ctSweepHeight(box, 0.3)).toBeGreaterThan(ctSweepHeight(box, 0.6));
  });
});
