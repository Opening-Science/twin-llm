import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";

import {
  BRAIN_REGIONS,
  brainRegionOf,
  UNSURE_REGIONS,
} from "@/packages/anatomy/brain-regions";

import {
  areaPageModel,
  areaRegions,
  HIDDEN_AREAS,
  INNER_AREAS,
  isBrainPage,
  isNamedArea,
  regionLabels,
  wholeBrainRegions,
} from "./brain-areas";
import {
  DEEP_BRAIN,
  DEEP_BRAIN_TITLE,
  DEEP_PART_PAGES,
  type DeepPartPage,
  INSIDE_PART_IDS,
  INSIDE_PARTS,
  insidePartOf,
} from "./brain-inside";
import { areaPieces, regionColour } from "./brain-pieces";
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
      expect(html).toMatch(new RegExp(`>${name}</(span|a)>`));
    }
    expect(html).toContain(ORGAN_PAGE_COPY.insideNote);
    expect(html).toContain("not your own deep parts of the brain");
  });
});

/** A colour in OKLab, where distance is close to the difference one sees. */
const okLab = (hex: string): Vector3 => {
  const { r, g, b } = new Color(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const k = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return new Vector3(
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * k,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * k,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * k,
  );
};

describe("the page of one deep part", () => {
  const page = (part: DeepPartPage) =>
    renderToStaticMarkup(
      <OrganScreen
        model={areaPageModel(part, null)}
        atlasId="hra-f"
        demoPerson={false}
        regions={{ url: "/api/anatomy/brain/hra-f?v=1", area: part, links: [] }}
      />,
    );

  test("is there for every part of more than one region, and opens from its name", () => {
    const several = INSIDE_PART_IDS.filter(
      (part) =>
        [...BRAIN_REGIONS].filter(
          ([key, { area }]) => insidePartOf({ key, area }) === part,
        ).length > 1,
    );
    expect(several).toEqual([...DEEP_PART_PAGES]);
    const links = areaPageModel(DEEP_BRAIN, "hra-m").parts.map((part) => part.href);
    expect(links.filter((href) => href !== null)).toEqual(
      DEEP_PART_PAGES.map((part) => `/digital-twin/organ/${part}?atlas=hra-m`),
    );
    for (const part of DEEP_PART_PAGES) {
      expect(isBrainPage(part)).toBe(true);
      // Not even the thalamus, whose rest has the page's own key.
      const own = areaPageModel(part, null).parts;
      expect(own.every((region) => region.href === null)).toBe(true);
      expect(isNamedArea(part)).toBe(false);
    }
  });

  test("does not repeat its own name in every name on the picture", () => {
    const names = (part: DeepPartPage) =>
      regionLabels(areaPageModel(part, null).parts).map((label) => label.text);
    expect(names("thalamus")).toContain("Pulvinar");
    expect(names("thalamus")).toContain("Rest of the thalamus");
    expect(names("amygdala")).toContain("Medial nucleus");
    for (const part of DEEP_PART_PAGES) {
      expect(new Set(names(part)).size).toBe(names(part).length);
    }
  });

  test("names each of its regions, and draws them and nothing else", () => {
    for (const part of DEEP_PART_PAGES) {
      const keys = areaRegions(part).map((region) => region.group);
      expect(keys.length).toBeGreaterThan(1);
      for (const key of keys) expect(partOf(key)).toBe(part);
      expect(areaPieces(wholeFile(), part).map((piece) => piece.id)).toEqual(keys);
    }
  });

  test("shows what lies between the nuclei as glass, so that it hides none of them", () => {
    const glass = DEEP_PART_PAGES.flatMap((part) =>
      areaPieces(wholeFile(), part)
        .filter((piece) => piece.glass)
        .map((piece) => piece.id),
    );
    expect(glass).toEqual(["thalamus", "amygdaloid_complex"]);
  });

  test("gives a part's regions colours that tell apart, as on the areas the whole brain does not name", () => {
    for (const part of [...DEEP_PART_PAGES, ...HIDDEN_AREAS, ...INNER_AREAS]) {
      const colours = areaRegions(part).map((_, index) =>
        okLab(regionColour(part, index)),
      );
      colours.forEach((colour, index) => {
        for (const other of colours.slice(0, index)) {
          // Below about 0.05 two colours are hard to tell apart.
          expect(colour.distanceTo(other)).toBeGreaterThan(0.055);
        }
      });
    }
  });

  test("leads back to the deep parts and on to everything else inside", () => {
    const model = areaPageModel("thalamus", null);
    expect(model.parent).toEqual({
      label: DEEP_BRAIN_TITLE,
      href: "/digital-twin/organ/deep-brain",
    });
    expect(model.nearby).toHaveLength(7);
  });

  test("says what a piece is that its name does not tell", () => {
    expect(page("thalamus")).toContain("drawn as glass");
    expect(page("brain-ventricles")).toContain("Ventricles of the brain</h1>");
    expect(page("brain-ventricles")).toContain("The gap in front of the posterior horn");
    expect(page("hippocampus")).not.toContain("null");
  });
});
