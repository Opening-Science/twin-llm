import {
  BRAIN_AREAS,
  BRAIN_REGIONS,
  type BrainAreaId,
  type BrainNode,
  UNSURE_REGIONS,
} from "@/packages/anatomy/brain-regions";
import { type AtlasId } from "@/packages/anatomy/manifest";

import {
  DEEP_BRAIN,
  DEEP_BRAIN_TITLE,
  DEEP_PART_PAGES,
  type DeepPartPage,
  INSIDE_PART_IDS,
  INSIDE_PARTS,
  insidePartOf,
  isDeepPartPage,
} from "./brain-inside";
import { type LabelScreen, type OrganLabel } from "./organ-labels";
import {
  organPageHref,
  type OrganPageLink,
  type OrganPageModel,
  type OrganPagePart,
} from "./organ-page";

/**
 * The brain's lobes, its cerebellum and its brainstem (#1336): each is named on
 * the brain's page and has a page of its own, `/digital-twin/organ/frontal-lobe`,
 * with its regions named. Pure; the drawing is in `brain-pieces.ts`.
 */

/** The areas with a page, in the order the brain's page lists them. */
export const NAMED_AREAS = [
  "frontal-lobe",
  "parietal-lobe",
  "temporal-lobe",
  "occipital-lobe",
  "cerebellum",
  "brainstem",
] as const satisfies readonly BrainAreaId[];

export type NamedArea = (typeof NAMED_AREAS)[number];

export const isNamedArea = (value: string | null): value is NamedArea =>
  value !== null && (NAMED_AREAS as readonly string[]).includes(value);

/**
 * Areas of the brain's surface with a page and no name on the brain's picture,
 * where they hardly show: the insula lies in the fold between the lobes, the
 * cingulate gyrus where the two halves face, the other two on the underside.
 */
export const HIDDEN_AREAS = [
  "insula",
  "cingulate-gyrus",
  "parahippocampal-gyrus",
  "olfactory-areas",
] as const;

export type HiddenArea = (typeof HIDDEN_AREAS)[number];

export const isHiddenArea = (value: string | null): value is HiddenArea =>
  value !== null && (HIDDEN_AREAS as readonly string[]).includes(value);

/** Inside the brain, but not on the picture of the deep parts, which they would crowd or cover. */
export const INNER_AREAS = [
  "white-matter",
  "other-deep-parts",
] as const satisfies readonly BrainAreaId[];

export type InnerArea = (typeof INNER_AREAS)[number];

export const isInnerArea = (value: string | null): value is InnerArea =>
  value !== null && (INNER_AREAS as readonly string[]).includes(value);

/** What has a page drawn from the regions file: an area, the deep parts together, or one of them. */
export type BrainPage =
  NamedArea | HiddenArea | InnerArea | typeof DEEP_BRAIN | DeepPartPage;

export const isBrainPage = (value: string | null): value is BrainPage =>
  value === DEEP_BRAIN ||
  isNamedArea(value) ||
  isHiddenArea(value) ||
  isInnerArea(value) ||
  isDeepPartPage(value);

/** The pages the whole brain links to; what lies inside opens from the page of the deep parts. */
const BRAIN_PAGES: readonly BrainPage[] = [...NAMED_AREAS, ...HIDDEN_AREAS, DEEP_BRAIN];

const INNER_PAGES: readonly BrainPage[] = [...DEEP_PART_PAGES, ...INNER_AREAS];

const opensFromInside = (page: BrainPage): boolean =>
  isDeepPartPage(page) || isInnerArea(page);

/** Opened from the middle of the brain, the side they face; the others from the outside. */
export const opensFromMiddle = (page: BrainPage): boolean =>
  page === DEEP_BRAIN ||
  isDeepPartPage(page) ||
  page === "other-deep-parts" ||
  page === "cingulate-gyrus" ||
  page === "parahippocampal-gyrus";

/** Titles that differ from the name of the area or part. */
const OWN_TITLES: Partial<Record<BrainPage, string>> = {
  [DEEP_BRAIN]: DEEP_BRAIN_TITLE,
  "brain-ventricles": "Ventricles of the brain",
  "parahippocampal-gyrus": "Parahippocampal gyrus",
  "other-deep-parts": "Other deep parts of the brain",
};

const NAMES: Readonly<Partial<Record<string, string>>> = {
  ...BRAIN_AREAS,
  ...INSIDE_PARTS,
};

const brainPageTitle = (page: BrainPage): string =>
  OWN_TITLES[page] ?? NAMES[page] ?? page;

/** Whether a page about one area or one deep part draws this region. */
export const isRegionOf = (
  page: BrainPage,
  region: Pick<BrainNode, "key" | "area">,
): boolean =>
  page === "parahippocampal-gyrus"
    ? // The table keeps it with the hippocampus, whose own page draws only that.
      region.area === "hippocampus" && insidePartOf(region) === null
    : isNamedArea(page) || isHiddenArea(page) || isInnerArea(page)
      ? region.area === page
      : insidePartOf(region) === page;

/** What a page draws from the brain's regions file. */
export type BrainRegionsView = Readonly<{
  /** Where the browser gets the file. */
  url: string;
  /** The one area the page is about, or the deep parts; null for the whole brain. */
  area: BrainPage | null;
  /**
   * On the whole brain, the pages it links to: first the areas it names, then those
   * it does not, then the deep parts. None on those pages.
   */
  links: readonly OrganPageLink[];
}>;

const areaLink = (area: BrainPage, asked: AtlasId | null): OrganPageLink => ({
  label: brainPageTitle(area),
  href: organPageHref({ key: area, side: null }, asked),
});

/** The page of the whole brain; `asked` keeps a reader on the atlas they came with. */
export const wholeBrainRegions = (
  url: string,
  asked: AtlasId | null,
): BrainRegionsView => ({
  url,
  area: null,
  links: BRAIN_PAGES.map((area) => areaLink(area, asked)),
});

/** The link from an area's page back to the brain's. */
export const brainLink = (asked: AtlasId | null): OrganPageLink => ({
  label: "Brain",
  href: organPageHref({ key: "brain", side: null }, asked),
});

/** An area's named regions, in the table's order, or the deep parts. */
export const areaRegions = (area: BrainPage): readonly OrganPagePart[] =>
  area === DEEP_BRAIN
    ? INSIDE_PART_IDS.map((id) => ({
        group: id,
        label: INSIDE_PARTS[id],
        count: 1,
        href: null,
      }))
    : [...BRAIN_REGIONS].flatMap(([key, region]) =>
        isRegionOf(area, { key, area: region.area })
          ? [{ group: key, label: region.name, count: 1, href: null }]
          : [],
      );

/** How many regions of an area are drawn without a name, since the file's does not fit. */
export const unnamedRegions = (area: BrainPage): number =>
  [...UNSURE_REGIONS.values()].filter((place) => place === area).length;

/** The page of one area or of the deep parts: what it names, and the others to go on to. */
export const areaPageModel = (
  area: BrainPage,
  asked: AtlasId | null,
): OrganPageModel => ({
  ref: { key: area, side: null },
  title: brainPageTitle(area),
  main: [area],
  attached: [],
  glass: false,
  parts: areaRegions(area).map((part) =>
    // A page never links to itself: the thalamus has a region of the same key.
    area === DEEP_BRAIN && isDeepPartPage(part.group)
      ? { ...part, href: areaLink(part.group, asked).href }
      : part,
  ),
  sides: [],
  nearby: (opensFromInside(area)
    ? INNER_PAGES
    : area === DEEP_BRAIN
      ? [...INNER_AREAS, ...BRAIN_PAGES]
      : BRAIN_PAGES
  )
    .filter((other) => other !== area)
    .map((other) => areaLink(other, asked)),
  system: "nervous",
  parent: opensFromInside(area) ? areaLink(DEEP_BRAIN, asked) : brainLink(asked),
});

/** "Pulvinar of thalamus" under the title "Thalamus" is the pulvinar. */
const OF_THE_PAGE = / of (the )?(thalamus|hypothalamus|amygdala)$/;

/**
 * The names on an area's picture: its regions, without the words that repeat the
 * title, which leaves room for more of them. The list beside it has the full names.
 */
export const regionLabels = (parts: readonly OrganPagePart[]): readonly OrganLabel[] =>
  parts.map((part) => ({
    id: part.group,
    text: part.label.startsWith("Rest of")
      ? part.label
      : part.label.replace(OF_THE_PAGE, ""),
    side: "right",
    href: part.href,
  }));

/**
 * The names once the whole brain is drawn in its areas: one for each area, which
 * opens its page, and those of the parts beside the brain. The whole brain's own
 * name goes: its areas stand in for it.
 */
export const brainLabels = (
  labels: readonly OrganLabel[],
  links: readonly OrganPageLink[],
): readonly OrganLabel[] => [
  ...NAMED_AREAS.map((area, index): OrganLabel => ({
    id: area,
    text: BRAIN_AREAS[area],
    side: "right",
    href: links[index]?.href ?? null,
  })),
  ...labels.slice(1),
];

/**
 * Each name on the side of the picture its dot is nearer to. The brain is turned
 * right round, so a fixed side would draw its lines across it.
 */
export const onNearerSide = (
  labels: readonly OrganLabel[],
  screen: LabelScreen,
): readonly OrganLabel[] =>
  labels.map((label) => {
    const dot = screen.dots.find((row) => row.id === label.id);
    return dot ? { ...label, side: dot.x < screen.width / 2 ? "left" : "right" } : label;
  });
