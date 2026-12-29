import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";

import {
  BRAIN_REGIONS,
  brainRegionOf,
  UNSURE_REGIONS,
} from "@/packages/anatomy/brain-regions";

import { areaPageModel, isBrainPage, wholeBrainRegions } from "./brain-areas";
import {
  DEEP_BRAIN,
  DEEP_BRAIN_TITLE,
  INSIDE_PART_IDS,
  INSIDE_PARTS,
  insidePartOf,
} from "./brain-inside";
import { areaPieces } from "./brain-pieces";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { OrganScreen } from "./organ-screen";

/** The part a region belongs to, by its key in the file. */
const partOf = (key: string) => insidePartOf(brainRegionOf(`Allen_${key}_R`)!);

/** The file: every region on both sides, each a box of its own. */
const wholeFile = (without = ""): Group => {
  const root = new Group();
  [...BRAIN_REGIONS.keys(), ...UNSURE_REGIONS.keys()]
    .filter((key) => partOf(key) !== without)
    .forEach((key, index) => {
      for (const side of ["L", "R"]) {
        const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
        mesh.name = `Allen_${key}_${side}`;
        mesh.position.set(index * 2, 0, side === "L" ? -5 : 5);
        root.add(mesh);
      }
    });
  return root;
};

describe("the parts inside the brain", () => {
  test("join the thalamus, hypothalamus and amygdala from all their regions", () => {
    for (const area of ["thalamus", "hypothalamus", "amygdala"] as const) {
      const keys = [...BRAIN_REGIONS].flatMap(([key, region]) =>
        region.area === area ? [key] : [],
      );
      expect(keys.length).toBeGreaterThan(4);
      for (const key of keys) expect(partOf(key)).toBe(area);
    }
    expect(partOf("pulvinar_of_thalamus")).toBe("thalamus");
    expect(partOf("lateral_nucleus")).toBe("amygdala");
  });

  test("keep to the hippocampus itself, and never use a doubtful region", () => {
    expect(partOf("head_of_hippocampus")).toBe("hippocampus");
    expect(partOf("anterior_parahippocampal_gyrus")).toBeNull();
    for (const key of UNSURE_REGIONS.keys()) expect(partOf(key)).toBeNull();
  });
});

describe("the inside of the brain drawn", () => {
  const pieces = areaPieces(wholeFile(), DEEP_BRAIN);

  test("is each named part solid, in one shell of glass without a name", () => {
    expect(pieces.map((piece) => piece.id)).toEqual([...INSIDE_PART_IDS, null]);
    expect(pieces.filter((piece) => piece.glass).map((piece) => piece.id)).toEqual([
      null,
    ]);
  });

  test("is the half on the body's left alone", () => {
    for (const { mesh } of pieces) {
      mesh.geometry.computeBoundingBox();
      expect(mesh.geometry.boundingBox!.min.z).toBeCloseTo(4.5, 5);
    }
  });

  test("refuses a file that lacks a part the page names", () => {
    expect(() => areaPieces(wholeFile("fornix"), DEEP_BRAIN)).toThrow(
      "brain-regions-incomplete",
    );
  });
});

describe("the page of the deep parts", () => {
  const model = areaPageModel(DEEP_BRAIN, null);
  const html = renderToStaticMarkup(
    <OrganScreen
      model={model}
      atlasId="hra-f"
      demoPerson={false}
      regions={{ url: "/api/anatomy/brain/hra-f?v=1", area: DEEP_BRAIN, links: [] }}
    />,
  );

  test("opens from the brain's page and leads back to it", () => {
    expect(isBrainPage(DEEP_BRAIN)).toBe(true);
    expect(wholeBrainRegions("/file", null).links.at(-1)).toEqual({
      label: DEEP_BRAIN_TITLE,
      href: "/digital-twin/organ/deep-brain",
    });
    expect(html).toContain("← Brain");
  });

  test("lists every part it draws, and says what the glass is", () => {
    for (const name of Object.values(INSIDE_PARTS)) {
      expect(html).toContain(`>${name}</span>`);
    }
    expect(html).toContain(ORGAN_PAGE_COPY.insideNote);
    expect(html).toContain("not your own deep parts of the brain");
  });
});
