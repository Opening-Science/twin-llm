import { describe, expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";

import { areaRegions, NAMED_AREAS } from "./brain-areas";
import { areaPieces, brainPieces, regionColour } from "./brain-pieces";

/** One region of each named area, by its name in the file. */
const REGIONS = [
  "Allen_primary_motor_cortex_L",
  "Allen_precuneus_L",
  "Allen_temporal_pole_L",
  "Allen_cuneus_L",
  "Allen_cerebellar_vermis_L",
  "Allen_red_nucleus_L",
];

const region = (name: string, x = 0): Mesh => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  mesh.name = name;
  mesh.position.set(x, 0, 0);
  return mesh;
};

const file = (...names: string[]): Group => {
  const root = new Group();
  const half = new Group();
  root.add(half);
  names.forEach((name, index) => half.add(region(name, index * 2)));
  return root;
};

describe("the brain drawn from its regions", () => {
  test("is one mesh for each area, however many regions it has", () => {
    const pieces = brainPieces(file(...REGIONS, "Allen_primary_motor_cortex_R"));
    expect(pieces.map((piece) => piece.id)).toEqual([...NAMED_AREAS]);
    // A box has 24 points: the frontal lobe holds two regions here, the others one.
    const sizes = pieces.map(({ mesh }) => mesh.geometry.getAttribute("position").count);
    expect(sizes).toEqual([48, 24, 24, 24, 24, 24]);
  });

  test("keeps each region where the file has it", () => {
    const parietal = brainPieces(file(...REGIONS))[1]!.mesh.geometry;
    parietal.computeBoundingBox();
    expect(parietal.boundingBox!.min.x).toBeCloseTo(1.5, 5);
  });

  test("leaves out the deep parts, and draws a doubtful region without a name", () => {
    const deep = brainPieces(file(...REGIONS, "Allen_thalamus_L", "Allen_fornix_R"));
    expect(deep).toHaveLength(6);
    const doubtful = brainPieces(file(...REGIONS, "Allen_frontal_pole_L"));
    expect(doubtful.at(-1)!.id).toBeNull();
  });

  test("goes by the file's name where the loader renamed the node", () => {
    const root = file(...REGIONS);
    const renamed = region("Allen_cuneus_R_1", 20);
    renamed.userData.name = "Allen_cuneus_R";
    root.add(renamed);
    const occipital = brainPieces(root).find((piece) => piece.id === "occipital-lobe")!;
    expect(occipital.mesh.geometry.getAttribute("position").count).toBe(48);
  });

  test("refuses a file that lacks an area, so the page keeps the whole brain", () => {
    expect(() => brainPieces(file(...REGIONS.slice(1)))).toThrow(
      "brain-regions-incomplete",
    );
  });
});

describe("one area drawn alone", () => {
  /** Every region of the occipital lobe, on both sides. */
  const keys = areaRegions("occipital-lobe").map((region) => region.group);
  const both = keys.flatMap((key) => [`Allen_${key}_L`, `Allen_${key}_R`]);

  test("is one mesh for each of its regions, and nothing of the other areas", () => {
    const pieces = areaPieces(file(...both, ...REGIONS), "occipital-lobe");
    expect(pieces.map((piece) => piece.id)).toEqual(keys);
  });

  test("is only the half on the body's left, which the file calls right", () => {
    const [first] = areaPieces(file(...both), "occipital-lobe");
    // One box of 24 points, not two, and the second of the pair: at x = 2.
    expect(first!.mesh.geometry.getAttribute("position").count).toBe(24);
    first!.mesh.geometry.computeBoundingBox();
    expect(first!.mesh.geometry.boundingBox!.min.x).toBeCloseTo(1.5, 5);
  });

  test("draws a region whose name does not fit its place, without a name", () => {
    const names = areaRegions("temporal-lobe").map(({ group }) => `Allen_${group}_R`);
    const pieces = areaPieces(
      file(...names, "Allen_frontomarginal_gyrus_R"),
      "temporal-lobe",
    );
    expect(pieces.at(-1)!.id).toBeNull();
  });

  test("draws as glass only what encloses another region", () => {
    const names = areaRegions("brainstem").map(({ group }) => `Allen_${group}_R`);
    const pieces = areaPieces(file(...names), "brainstem");
    const glass = pieces.filter((piece) => piece.glass).map((piece) => piece.id);
    expect(glass).toEqual(["midbrain_tegmentum"]);
  });

  test("refuses a file that lacks one of its regions", () => {
    expect(() => areaPieces(file(...both.slice(2)), "occipital-lobe")).toThrow(
      "brain-regions-incomplete",
    );
  });

  test("gives neighbours in the list different colours", () => {
    for (const area of NAMED_AREAS) {
      const colours = areaRegions(area).map((_, index) => regionColour(area, index));
      colours.slice(1).forEach((colour, index) => {
        expect(colour).toMatch(/^#[0-9a-f]{6}$/);
        expect(colour).not.toBe(colours[index]!);
      });
    }
  });
});
