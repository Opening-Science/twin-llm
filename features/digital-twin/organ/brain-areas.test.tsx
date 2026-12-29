import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { BRAIN_ATTRIBUTION } from "@/packages/anatomy/brain";
import {
  BRAIN_AREAS,
  BRAIN_REGIONS,
  UNSURE_REGIONS,
} from "@/packages/anatomy/brain-regions";

import {
  areaPageModel,
  areaRegions,
  brainLabels,
  HIDDEN_AREAS,
  INNER_AREAS,
  isBrainPage,
  isNamedArea,
  NAMED_AREAS,
  onNearerSide,
  regionLabels,
  unnamedRegions,
  wholeBrainRegions,
} from "./brain-areas";
import { DEEP_PART_PAGES } from "./brain-inside";
import { AreaListView } from "./organ-areas";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { OrganScreen } from "./organ-screen";

const FILE_URL = "/api/anatomy/brain/hra-f?v=1";
const whole = wholeBrainRegions(FILE_URL, null);

describe("the areas of the brain", () => {
  test("have a page of their own each, under the organ pages' address", () => {
    expect(whole.links.map((link) => link.href)).toEqual(
      [...NAMED_AREAS, ...HIDDEN_AREAS, "deep-brain"].map(
        (page) => `/digital-twin/organ/${page}`,
      ),
    );
    for (const area of NAMED_AREAS) expect(isNamedArea(area)).toBe(true);
    for (const other of ["brain", "kidney", "insula", "", null]) {
      expect(isNamedArea(other)).toBe(false);
    }
  });

  test("keep a reader on the atlas they asked for", () => {
    const model = areaPageModel("cerebellum", "hra-m");
    for (const link of [...model.nearby, model.parent!]) {
      expect(link.href).toEndWith("?atlas=hra-m");
    }
  });

  test("name their regions, and count those drawn without a name", () => {
    const names = areaRegions("parietal-lobe").map((region) => region.label);
    expect(names).toContain("Precuneus");
    expect(names).toContain("Angular gyrus");
    expect(areaRegions("frontal-lobe").map((region) => region.group)).not.toContain(
      "frontal_pole",
    );
    expect(NAMED_AREAS.map(unnamedRegions)).toEqual([3, 0, 1, 0, 0, 0]);
    // These have no area, so no area's page may count them.
    expect([...UNSURE_REGIONS.values()].filter((area) => area === null)).toHaveLength(3);
  });

  test("lead back to the brain and on to every other page it links to", () => {
    const model = areaPageModel("frontal-lobe", null);
    expect(model.parent).toEqual({ label: "Brain", href: "/digital-twin/organ/brain" });
    expect(model.nearby.map((link) => link.label)).toEqual([
      ...NAMED_AREAS.slice(1).map((area) => BRAIN_AREAS[area]),
      "Insula",
      "Cingulate gyrus",
      "Parahippocampal gyrus",
      "Olfactory areas",
      "Deep parts of the brain",
    ]);
  });

  test("have a page where the whole brain hides them, which says so", () => {
    expect(HIDDEN_AREAS.map((area) => areaRegions(area).length)).toEqual([5, 4, 3, 5]);
    for (const area of HIDDEN_AREAS) {
      const model = areaPageModel(area, null);
      expect(isBrainPage(area)).toBe(true);
      expect(model.parent!.label).toBe("Brain");
      expect(model.nearby).toHaveLength(10);
      const html = renderToStaticMarkup(
        <OrganScreen
          model={model}
          atlasId="hra-f"
          demoPerson={false}
          regions={{ url: FILE_URL, area, links: [] }}
        />,
      );
      expect(html).toContain(`<h1 class="text-display">${model.title}</h1>`);
      expect(html).toContain(ORGAN_PAGE_COPY.hiddenAreaNotes[area]);
    }
  });
});

describe("the parts inside that the glass brain does not show", () => {
  test("have a page that opens from the deep parts, and says what it draws", () => {
    const inside = areaPageModel("deep-brain", null);
    for (const area of INNER_AREAS) {
      const model = areaPageModel(area, null);
      expect(isBrainPage(area)).toBe(true);
      expect(model.parent!.label).toBe("Deep parts of the brain");
      expect(inside.nearby.map((link) => link.label)).toContain(model.title);
      const html = renderToStaticMarkup(
        <OrganScreen
          model={model}
          atlasId="hra-f"
          demoPerson={false}
          regions={{ url: FILE_URL, area, links: [] }}
        />,
      );
      expect(html).toContain(ORGAN_PAGE_COPY.innerAreaNotes[area]);
    }
    // The optic radiation is only a short piece of what its name means.
    expect(INNER_AREAS.map(unnamedRegions)).toEqual([1, 0]);
  });

  test("leave no named region of the brain without a page, and none on two", () => {
    const pages = [...NAMED_AREAS, ...HIDDEN_AREAS, ...INNER_AREAS, ...DEEP_PART_PAGES];
    const shown = pages.flatMap((page) => areaRegions(page).map((part) => part.group));
    expect(shown.toSorted()).toEqual([...BRAIN_REGIONS.keys()].toSorted());
  });
});

describe("the names on the brain", () => {
  const labels = brainLabels(
    [
      { id: "allenbrain", text: "Brain", side: "left", href: null },
      { id: "brain", text: "Optic chiasm", side: "right", href: null },
    ],
    whole.links,
  );

  test("are its areas, each opening its page, beside the parts drawn with it", () => {
    expect(labels.map((label) => label.text)).toEqual([
      ...NAMED_AREAS.map((area) => BRAIN_AREAS[area]),
      "Optic chiasm",
    ]);
    expect(labels[0]!.href).toBe("/digital-twin/organ/frontal-lobe");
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

  test("are listed beside the picture only while it draws them, with the credit", () => {
    const list = (drawn: boolean) =>
      renderToStaticMarkup(<AreaListView drawn={drawn} links={whole.links} />);
    expect(list(false)).toBe("");
    for (const link of whole.links) expect(list(true)).toContain(`href="${link.href}"`);
    expect(list(true)).toContain(BRAIN_ATTRIBUTION);
  });
});

describe("a lobe's page", () => {
  const model = areaPageModel("frontal-lobe", null);
  const html = renderToStaticMarkup(
    <OrganScreen
      model={model}
      atlasId="hra-f"
      demoPerson={false}
      regions={{ url: FILE_URL, area: "frontal-lobe", links: [] }}
    />,
  );

  test("has the lobe's name as its title and the way back to the brain", () => {
    expect(html).toContain('<h1 class="text-display">Frontal lobe</h1>');
    expect(html).toContain('href="/digital-twin/organ/brain"');
    expect(html).toContain("← Brain");
  });

  test("lists its regions, and not the lobe itself as one of them", () => {
    for (const part of model.parts) expect(html).toContain(`>${part.label}</span>`);
    const names = regionLabels(model.parts).map((label) => label.text);
    expect(names).toContain("Primary motor cortex");
    expect(names).not.toContain("Frontal lobe");
  });

  test("says that one half is shown, what is grey, and whose work it is", () => {
    expect(html).toContain(ORGAN_PAGE_COPY.oneHalf);
    expect(html).toContain(ORGAN_PAGE_COPY.mirrorNote);
    expect(html).toContain("3 regions are grey");
    expect(html).toContain(BRAIN_ATTRIBUTION);
  });
});
