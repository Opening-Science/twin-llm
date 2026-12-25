import { expect, test } from "bun:test";
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  Vector3,
} from "three";

import {
  fullBodyVesselsOn,
  replaceStandaloneVasculature,
  thenInRoot,
  vesselFrameOf,
  vesselWarpOf,
  warpInFrame,
} from "./standalone-vasculature";
import { type VesselFit } from "./vessel-fit";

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
  // Registered at the heart only, the frame alone carries the particles.
  expect(vesselWarpOf(fitted.organs)).toBeNull();
});

test("a particle warped in BodyParts3D's frame lands where the fit put its vessel", () => {
  const registration = new Matrix4()
    .makeScale(1.1, 1.1, 1.1)
    .setPosition(0.02, -0.1, 0.03);
  const bend = (point: Vector3) => point.add(new Vector3(0.05 * point.y, 0, -0.01));
  const fit: VesselFit = {
    registration,
    sideOf: () => 0,
    warp: (point) => {
      bend(point.applyMatrix4(registration));
    },
  };
  const bodyWorld = new Matrix4().makeTranslation(0.3, 0, -0.2);
  const fromOrgans = new Matrix4().makeTranslation(-1, 0.5, 0).invert();
  // The frame `replaceStandaloneVasculature` returns for a fit.
  const frame = fromOrgans.clone().multiply(registration).multiply(bodyWorld);
  const warp = warpInFrame(fit, bodyWorld);
  for (const authored of [new Vector3(0, 1.4, 0.1), new Vector3(-0.2, 0.3, 0)]) {
    const vessel = authored.clone().applyMatrix4(bodyWorld);
    fit.warp(vessel, new Vector3(0, 1, 0));
    vessel.applyMatrix4(fromOrgans);
    const particle = authored.clone();
    warp(particle);
    expect(particle.applyMatrix4(frame).distanceTo(vessel)).toBeLessThan(1e-9);
  }
});

test("a later move of the vessels, in the atlas's frame, carries the particles too", () => {
  const intoRoot = new Matrix4().makeScale(2, 2, 2).setPosition(0, 1, 0);
  const lift = (point: Vector3) => void point.setY(point.y + 0.1);
  const warp = thenInRoot((point) => void point.setX(point.x + 0.01), intoRoot, lift);
  const particle = new Vector3(0.1, 0.2, 0);
  warp(particle);
  // In the root's frame: warped (0.11, 0.2) → (0.22, 1.4), lifted to 1.5, then back.
  expect(particle.x).toBeCloseTo(0.11, 9);
  expect(particle.y).toBeCloseTo(0.25, 9);
});

test("a particle follows the leg of the vessel it rides in, not the leg its place suggests", () => {
  const sides: number[] = [];
  const fit: VesselFit = {
    registration: new Matrix4(),
    sideOf: () => 0,
    warp: (_point, _normal, side = 0) => void sides.push(side),
  };
  const fromVessel = warpInFrame(fit, new Matrix4(), (point) =>
    point.x > 0 ? -1 : null,
  );
  fromVessel(new Vector3(0.01, -0.2, 0));
  fromVessel(new Vector3(-0.01, -0.2, 0));
  expect(sides).toEqual([-1, 0]);
});

test("only Your Twin's female demo body on HRA female takes BodyParts3D's vessels", () => {
  const installed = { bodyparts3d: true, "hra-f": true, "hra-m": true };
  const female = {
    demo: true,
    sex: "female",
    atlasId: "hra-f",
    fitted: false,
    installed,
  } as const;
  expect(fullBodyVesselsOn(female)).toBe(true);
  expect(fullBodyVesselsOn({ ...female, sex: "male" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, demo: false, sex: null })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, atlasId: "bodyparts3d" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, atlasId: "hra-m" })).toBe(false);
  expect(fullBodyVesselsOn({ ...female, fitted: true })).toBe(false);
  // Not installed: not asked for and not credited. Not known yet: as when installed.
  expect(
    fullBodyVesselsOn({ ...female, installed: { ...installed, bodyparts3d: false } }),
  ).toBe(false);
  expect(fullBodyVesselsOn({ ...female, installed: null })).toBe(true);
});
