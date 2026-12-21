import { expect, test } from "bun:test";
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Vector3,
} from "three";

import {
  fullBodyVesselsOn,
  replaceStandaloneVasculature,
  vesselFrameOf,
} from "./standalone-vasculature";

const surface = (positions: number[]) =>
  new Mesh(
    new BufferGeometry().setAttribute(
      "position",
      new Float32BufferAttribute(positions, 3),
    ),
  );

test("replaces only the native vessel mesh with the aligned, non-heart triangles", () => {
  const body = new Group();
  body.userData.structures = [
    { system: "cardiovascular", ontologyid: "FMA:7247" },
    { system: "cardiovascular", ontologyid: "FMA:50720" },
  ];
  const cardiovascular = surface([0, 2, 0, 2, 2, 0, 0, 4, 0, 0, 0, 0, 2, 0, 0, 0, 2, 1]);
  cardiovascular.userData.system = "cardiovascular";
  cardiovascular.geometry
    .setIndex([0, 1, 2, 3, 4, 5])
    .setAttribute("_structure", new Float32BufferAttribute([0, 0, 0, 1, 1, 1], 1));
  body.add(cardiovascular);

  const organs = new Group();
  const heart = surface([10, 4, 0, 14, 4, 0, 10, 8, 0]);
  heart.userData.anatomical_structure_of = "#VHMHeartV1.1";
  const native = surface([10, 0, 0, 14, 0, 0, 10, 1, 0]);
  native.userData.anatomical_structure_of = "#VHMBloodVasculature";
  organs.add(heart, native);

  const frame = replaceStandaloneVasculature(organs, body);

  expect(organs.children[0]).toBe(heart);
  expect(native.parent).toBeNull();
  const vessels = organs.children[1];
  if (!(vessels instanceof Mesh)) throw new Error("Missing replacement vessels");
  expect(vessels.userData.anatomical_structure_of).toBe("#VHMBloodVasculature");
  expect([...(vessels.geometry.index?.array ?? [])]).toEqual([3, 4, 5]);
  expect(vessels.scale.toArray()).toEqual([2, 2, 2]);
  expect(vessels.position.toArray()).toEqual([10, 0, 0]);
  expect(new Box3().setFromObject(vessels).min.y).toBe(0);

  // The particles, authored in BodyParts3D's frame, land where the vessels did.
  const point = new Vector3(2, 0, 0);
  expect(point.clone().applyMatrix4(frame).toArray()).toEqual(
    point.applyMatrix4(vessels.matrix).toArray(),
  );
  expect(vesselFrameOf(organs)).toBeNull();
  organs.userData.vesselFrame = frame;
  expect(vesselFrameOf(organs)).toBe(frame);
});

test("without anatomy landmarks the anatomy fit falls back to the heart", () => {
  const build = () => {
    const body = new Group();
    body.userData.structures = [
      { system: "cardiovascular", ontologyid: "FMA:7247" },
      { system: "cardiovascular", ontologyid: "FMA:50720" },
    ];
    const cardiovascular = surface([
      0, 2, 0, 2, 2, 0, 0, 4, 0, 0, 0, 0, 2, 0, 0, 0, 2, 1,
    ]);
    cardiovascular.userData.system = "cardiovascular";
    cardiovascular.geometry
      .setIndex([0, 1, 2, 3, 4, 5])
      .setAttribute("_structure", new Float32BufferAttribute([0, 0, 0, 1, 1, 1], 1));
    body.add(cardiovascular);
    const organs = new Group();
    const heart = surface([10, 4, 0, 14, 4, 0, 10, 8, 0]);
    heart.userData.anatomical_structure_of = "#VHFHeartV1.1";
    const native = surface([10, 0, 0, 14, 0, 0, 10, 1, 0]);
    native.userData.anatomical_structure_of = "#VHFBloodVasculature";
    organs.add(heart, native);
    return { organs, body };
  };
  const plain = build();
  const fitted = build();
  const warn = console.warn;
  const warnings: unknown[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args[0]);
  try {
    expect(
      replaceStandaloneVasculature(fitted.organs, fitted.body, true).toArray(),
    ).toEqual(replaceStandaloneVasculature(plain.organs, plain.body).toArray());
  } finally {
    console.warn = warn;
  }
  expect(warnings).toContain(
    "[anatomy] Vessels registered at the heart: anatomy landmarks missing.",
  );
  expect(fitted.organs.children[1]?.matrix.toArray()).toEqual(
    plain.organs.children[1]?.matrix.toArray(),
  );
});

test("only Your Twin's female demo body on HRA female takes BodyParts3D's vessels", () => {
  const female = { demo: true, sex: "female", atlasId: "hra-f", fitted: false } as const;
  expect(fullBodyVesselsOn(female)).toBe(true);
  expect(fullBodyVesselsOn({ ...female, sex: "male" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, demo: false, sex: null })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, atlasId: "bodyparts3d" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, atlasId: "hra-m" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, fitted: true })).toBe(false);
});
