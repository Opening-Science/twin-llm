import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";

import { BRAIN_ATTRIBUTION } from "@/packages/anatomy/brain";
import { BRAIN_AREAS } from "@/packages/anatomy/brain-regions";

import { brainLabels, brainPieces, NAMED_AREAS, onNearerSide } from "./brain-pieces";
import { AreaListView } from "./organ-areas";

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
    expect(pieces.map((piece) => piece.area)).toEqual([...NAMED_AREAS]);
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
    expect(doubtful.at(-1)!.area).toBeNull();
  });

  test("goes by the file's name where the loader renamed the node", () => {
    const root = file(...REGIONS);
    const renamed = region("Allen_cuneus_R_1", 20);
    renamed.userData.name = "Allen_cuneus_R";
    root.add(renamed);
    const occipital = brainPieces(root).find((piece) => piece.area === "occipital-lobe")!;
    expect(occipital.mesh.geometry.getAttribute("position").count).toBe(48);
  });

  test("refuses a file that lacks an area, so the page keeps the whole brain", () => {
    expect(() => brainPieces(file(...REGIONS.slice(1)))).toThrow(
      "brain-regions-incomplete",
    );
  });
});

describe("the names of the areas", () => {
  const labels = brainLabels([
    { id: "allenbrain", text: "Brain", side: "left", href: null },
    { id: "brain", text: "Optic chiasm", side: "right", href: null },
  ]);

  test("stand in for the whole brain's, beside the parts drawn with it", () => {
    expect(labels.map((label) => label.text)).toEqual([
      ...NAMED_AREAS.map((area) => BRAIN_AREAS[area]),
      "Optic chiasm",
    ]);
  });

  test("go to the side their dot is nearer to", () => {
    const screen = {
      dots: [
        { id: "frontal-lobe", x: 100, y: 50 },
        { id: "occipital-lobe", x: 700, y: 50 },
      ],
      width: 800,
      height: 400,
    };
    const side = (id: string) =>
      onNearerSide(labels, screen).find((label) => label.id === id)!.side;
    expect(side("frontal-lobe")).toBe("left");
    expect(side("occipital-lobe")).toBe("right");
  });

  test("are listed beside the picture only while it draws them", () => {
    expect(renderToStaticMarkup(<AreaListView drawn={false} />)).toBe("");
    const html = renderToStaticMarkup(<AreaListView drawn />);
    for (const area of NAMED_AREAS) expect(html).toContain(BRAIN_AREAS[area]);
    // The credit stands wherever the regions show.
    expect(html).toContain(BRAIN_ATTRIBUTION);
  });
});
