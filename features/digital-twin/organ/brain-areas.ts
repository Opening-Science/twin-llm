import {
  BRAIN_AREAS,
  BRAIN_REGIONS,
  type BrainAreaId,
  UNSURE_REGIONS,
} from "@/packages/anatomy/brain-regions";
import { type AtlasId } from "@/packages/anatomy/manifest";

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

/** The areas' names, for "Did you mean …?" on an address that is close to one. */
export const NAMED_AREA_NAMES: readonly Readonly<{ key: NamedArea; label: string }>[] =
  NAMED_AREAS.map((key) => ({ key, label: BRAIN_AREAS[key] }));

/** What a page draws from the brain's regions file. */
export type BrainRegionsView = Readonly<{
  /** Where the browser gets the file. */
  url: string;
  /** The one area the page is about; null on the page of the whole brain. */
  area: NamedArea | null;
  /** The pages of the areas, which the whole brain names; none on an area's own page. */
  links: readonly OrganPageLink[];
}>;

const areaLink = (area: NamedArea, asked: AtlasId | null): OrganPageLink => ({
  label: BRAIN_AREAS[area],
  href: organPageHref({ key: area, side: null }, asked),
});

/** The page of the whole brain; `asked` keeps a reader on the atlas they came with. */
export const wholeBrainRegions = (
  url: string,
  asked: AtlasId | null,
): BrainRegionsView => ({
  url,
  area: null,
  links: NAMED_AREAS.map((area) => areaLink(area, asked)),
});

/** The link from an area's page back to the brain's. */
export const brainLink = (asked: AtlasId | null): OrganPageLink => ({
  label: "Brain",
  href: organPageHref({ key: "brain", side: null }, asked),
});

/** An area's named regions, in the table's order. */
export const areaRegions = (area: NamedArea): readonly OrganPagePart[] =>
  [...BRAIN_REGIONS].flatMap(([key, region]) =>
    region.area === area
      ? [{ group: key, label: region.name, count: 1, href: null }]
      : [],
  );

/** How many regions of an area are drawn without a name, since the file's does not fit. */
export const unnamedRegions = (area: NamedArea): number =>
  [...UNSURE_REGIONS.values()].filter((place) => place === area).length;

/** The page of one area: its regions, and the other areas to go on to. */
export const areaPageModel = (
  area: NamedArea,
  asked: AtlasId | null,
): OrganPageModel => ({
  ref: { key: area, side: null },
  title: BRAIN_AREAS[area],
  main: [area],
  attached: [],
  glass: false,
  parts: areaRegions(area),
  sides: [],
  nearby: NAMED_AREAS.filter((other) => other !== area).map((other) =>
    areaLink(other, asked),
  ),
  system: "nervous",
  parent: brainLink(asked),
});

/** The names on an area's picture: its regions. The title already names the area. */
export const regionLabels = (parts: readonly OrganPagePart[]): readonly OrganLabel[] =>
  parts.map((part) => ({
    id: part.group,
    text: part.label,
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
