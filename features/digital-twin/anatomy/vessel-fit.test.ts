import { describe, expect, test } from "bun:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";

import {
  type AtlasAnatomy,
  crotchHeight,
  fitVessels,
  heightShift,
  legLine,
  legTransform,
  maleOnlyVertices,
  similarityFit,
  smoothstep,
} from "./vessel-fit";

const close = (actual: Vector3, expected: Vector3, digits = 6) => {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
  expect(actual.z).toBeCloseTo(expected.z, digits);
};

/** A plain body: trunk from 0.9 m to 1.7 m, two legs 0.1 m either side of x = 0. */
const skinPoints = (legOut = 0.1): Vector3[] => {
  const points: Vector3[] = [];
  for (let y = 0; y <= 1.7; y += 0.005) {
    for (let a = 0; a < 16; a += 1) {
      const angle = (a / 16) * Math.PI * 2;
      if (y < 0.85) {
        for (const side of [1, -1])
          points.push(
            new Vector3(
              side * legOut + Math.cos(angle) * 0.06,
              y,
              Math.sin(angle) * 0.06,
            ),
          );
      } else {
        points.push(new Vector3(Math.cos(angle) * 0.16, y, Math.sin(angle) * 0.1));
      }
    }
    if (y >= 0.85) points.push(new Vector3(0, y, 0));
  }
  return points;
};

const anatomy = (
  map: (point: Vector3) => Vector3,
  legOut = 0.1,
  kidneys: Vector3 | null = new Vector3(0, 1.1, -0.03),
): AtlasAnatomy => {
  const points = skinPoints(legOut).map(map);
  const floor = Math.min(...points.map(({ y }) => y));
  const top = Math.max(...points.map(({ y }) => y));
  return {
    landmarks: {
      brain: map(new Vector3(0, 1.6, 0.02)),
      trachea: map(new Vector3(0, 1.42, 0.04)),
      heart: map(new Vector3(0.03, 1.3, 0.05)),
      spineTop: map(new Vector3(0, 1.5, -0.06)),
      spineBottom: map(new Vector3(0, 1.0, -0.06)),
    },
    skin: { points, floor, height: top - floor },
    mid: map(new Vector3()).x,
    kidneys: kidneys && map(kidneys),
  };
};

describe("fitting BodyParts3D's vessels to an HRA atlas", () => {
  test("the overall step places the anchor exactly and finds a uniform scale", () => {
    const move = (p: Vector3) =>
      p
        .clone()
        .multiplyScalar(0.9)
        .add(new Vector3(0.1, -0.8, -0.2));
    const sources = [
      new Vector3(0, 1.6, 0),
      new Vector3(0, 1.4, 0.05),
      new Vector3(0.1, 1, 0),
    ];
    const pairs = sources.map((source) => ({ source, target: move(source) }));
    const { scale, offset } = similarityFit(pairs, pairs[1]!);
    expect(scale).toBeCloseTo(0.9, 9);
    close(offset, new Vector3(0.1, -0.8, -0.2));
  });

  test("the sideways and front-back shift is eased by height and held past the ends", () => {
    const shift = heightShift([
      { y: 1, dx: 0.02, dz: 0 },
      { y: 0, dx: 0, dz: 0.01 },
    ]);
    expect(shift(0.5)).toEqual({ dx: 0.01, dy: 0, dz: 0.005 });
    expect(shift(-1)).toMatchObject({ dx: 0, dz: 0.01 });
    expect(shift(2)).toMatchObject({ dx: 0.02, dz: 0 });
  });

  test("the up-and-down shift lands each level, then fades out below the lowest", () => {
    const shift = heightShift([
      { y: 1.5, dx: 0, dy: 0.04, dz: 0 },
      { y: 1.2, dx: 0, dy: 0, dz: 0 },
      { y: 1, dx: 0, dy: 0.03, dz: 0 },
    ]);
    expect(shift(1.5).dy).toBeCloseTo(0.04, 9);
    expect(shift(1.35).dy).toBeCloseTo(0.02, 9);
    expect(shift(1.6).dy).toBeCloseTo(0.04, 9);
    // Through the pelvis it fades to nothing, 0.12 m below the lowest level.
    expect(shift(0.94).dy).toBeCloseTo(0.015, 9);
    expect(shift(0.8).dy).toBe(0);
  });

  test("an up-and-down shift that would fold the body over is left out", () => {
    // Moving the upper level down past most of the gap would squeeze it below half.
    const shift = heightShift([
      { y: 1.1, dx: 0.01, dy: -0.08, dz: 0 },
      { y: 1, dx: 0, dy: 0, dz: 0 },
    ]);
    expect(shift(1.1)).toEqual({ dx: 0.01, dy: 0, dz: 0 });
  });

  test("the leg blend runs either way between its edges", () => {
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(1, 0, 2)).toBe(0);
    expect(smoothstep(1, 0, -1)).toBe(1);
  });

  test("a leg is turned and scaled as a whole onto the other leg's line", () => {
    const from = { top: new Vector3(0.1, 0.7, 0), bottom: new Vector3(0.1, 0.1, 0) };
    const to = { top: new Vector3(0.15, 0.6, 0), bottom: new Vector3(0.25, 0.1, 0) };
    const { apply } = legTransform(from, to);
    close(apply(from.top.clone()), to.top);
    close(apply(from.bottom.clone()), to.bottom);
  });

  test("the crotch and the legs' centre lines are read from the skin", () => {
    const points = skinPoints(0.12);
    const skin = { points, floor: 0, height: 1.7 };
    expect(crotchHeight(skin, 0)).toBeCloseTo(0.85, 2);
    const left = legLine(skin, 0, 0.85, 1);
    expect(left?.top.x).toBeCloseTo(0.12, 2);
    expect(left?.bottom.x).toBeCloseTo(0.12, 2);
  });

  test("vessels of a body that only differs by scale and place land where the anatomy does", () => {
    const move = (p: Vector3) =>
      p
        .clone()
        .multiplyScalar(0.95)
        .add(new Vector3(0, -0.8, -0.1));
    const fit = fitVessels(
      anatomy((p) => p.clone()),
      anatomy(move),
    );
    if (!fit) throw new Error("No fit");
    for (const source of [new Vector3(0.02, 1.62, 0.03), new Vector3(0.1, 0.3, 0.01)]) {
      const point = source.clone();
      fit.warp(point, new Vector3(0, 1, 0));
      close(point, move(source), 3);
    }
  });

  test("leg vessels follow legs that stand wider apart, and the head does not move", () => {
    const fit = fitVessels(
      anatomy((p) => p.clone()),
      anatomy((p) => p.clone(), 0.15),
    );
    if (!fit) throw new Error("No fit");
    const knee = new Vector3(0.1, 0.4, 0);
    fit.warp(knee, new Vector3(0, 1, 0));
    expect(knee.x).toBeCloseTo(0.15, 2);
    const head = new Vector3(0.05, 1.62, 0);
    fit.warp(head, new Vector3(0, 1, 0));
    close(head, new Vector3(0.05, 1.62, 0), 6);
  });

  test("the kidneys set the height between the spine's ends, and nothing else", () => {
    const fit = fitVessels(
      anatomy((p) => p.clone()),
      anatomy((p) => p.clone(), 0.1, new Vector3(0, 1.12, -0.03)),
    );
    if (!fit) throw new Error("No fit");
    const kidney = new Vector3(0.05, 1.1, -0.03);
    fit.warp(kidney, new Vector3(0, 1, 0));
    close(kidney, new Vector3(0.05, 1.12, -0.03), 6);
    const brain = new Vector3(0, 1.6, 0.02);
    fit.warp(brain, new Vector3(0, 1, 0));
    close(brain, new Vector3(0, 1.6, 0.02), 6);
    // Without kidneys in either atlas the fit holds as before.
    expect(
      fitVessels(
        anatomy((p) => p.clone(), 0.1, null),
        anatomy((p) => p.clone()),
      ),
    ).not.toBeNull();
  });

  test("a vessel given its leg follows that leg as a whole, even at the midline", () => {
    const fit = fitVessels(
      anatomy((p) => p.clone()),
      anatomy((p) => p.clone(), 0.15),
    );
    if (!fit) throw new Error("No fit");
    expect(fit.sideOf(new Vector3(0.1, 0.4, 0))).toBe(1);
    expect(fit.sideOf(new Vector3(-0.1, 0.4, 0))).toBe(-1);
    expect(fit.sideOf(new Vector3(0.01, 0.4, 0))).toBe(0);
    const left = new Vector3(-0.002, 0.4, 0);
    const right = left.clone();
    fit.warp(left, new Vector3(0, 1, 0), 1);
    fit.warp(right, new Vector3(0, 1, 0), -1);
    expect(left.x).toBeGreaterThan(0.02);
    expect(right.x).toBeLessThan(-0.02);
  });

  test("a female atlas drops the male donor's genital vessels, and only those", () => {
    const vessels = new Mesh(
      new BufferGeometry()
        .setAttribute(
          "position",
          new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 2, 0, 0], 3),
        )
        .setAttribute("_structure", new Float32BufferAttribute([0, 1, 2], 1)),
    );
    const body = new Group();
    body.userData.structures = [
      { name: "femoral artery" },
      { name: "left dorsal artery of penis" },
      { name: "left testicular vein" },
    ];
    body.add(vessels);
    const organs = (group: string) => {
      const root = new Group();
      const organ = new Mesh(new BufferGeometry());
      organ.userData.anatomical_structure_of = group;
      root.add(organ);
      return root;
    };
    expect([...(maleOnlyVertices(organs("#VHFUterus"), vessels) ?? [])]).toEqual([
      0, 1, 1,
    ]);
    expect(maleOnlyVertices(organs("#VHMHeart"), vessels)).toBeNull();
  });
});
