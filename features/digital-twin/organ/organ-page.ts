import { ATLAS_IDS, ATLASES, type AtlasId } from "@/packages/anatomy/manifest";
import { type OrganSystem } from "@/packages/anatomy/systems";

import { nearestNames } from "../nearest-name";
import { type AtlasPartEntry, type Point, type Side } from "./atlas-part-list";

/**
 * One page for every part of the reference atlas (redesign step 4, #1336):
 * `/digital-twin/organ/kidney`, `/digital-twin/organ/right-kidney`,
 * `/digital-twin/organ/brain`. Everything a page says comes from the atlas's
 * own list of parts (`atlas-part-list.ts`); the two small tables here only say
 * which groups are drawn together as one organ and which organs lie along the
 * same path, since the atlas files carry neither.
 */
export const ORGAN_PAGE_PATH = "/digital-twin/organ";

/** A page's organ: its key, and one of a pair when the address names a side. */
export type OrganRef = Readonly<{ key: string; side: Side | null }>;

export const organSlug = ({ key, side }: OrganRef): string =>
  side ? `${side}-${key}` : key;

const atlasQuery = (atlasId: AtlasId | null): string =>
  atlasId ? `?${new URLSearchParams({ atlas: atlasId }).toString()}` : "";

/** The page's address; `atlasId` keeps a reader on the atlas they came with. */
export const organPageHref = (ref: OrganRef, atlasId: AtlasId | null = null): string =>
  `${ORGAN_PAGE_PATH}/${organSlug(ref)}${atlasQuery(atlasId)}`;

/**
 * The page of a part picked on Body, on the atlas it was picked on. Null where
 * the atlas has no single organs (BodyParts3D lights a whole system).
 */
export const pickedPartHref = (group: string | null, atlasId: AtlasId): string | null =>
  group === null || ATLASES[atlasId].scheme !== "hra"
    ? null
    : organPageHref({ key: pageKeyOfGroup(group), side: null }, atlasId);

/** The organ an address names; null for anything that is not a part's key. */
export const parseOrganSlug = (slug: string): OrganRef | null => {
  const found = /^(?:(left|right)-)?([a-z]{2,48})$/.exec(slug);
  if (!found) return null;
  const side = found[1] === "left" || found[1] === "right" ? found[1] : null;
  return { key: found[2]!, side };
};

type Composition = Readonly<{
  /** The page's title, where the atlas's own name for the group is not it. */
  title?: string;
  /** The groups that are the organ itself; the page's key when left out. */
  main?: readonly string[];
  /** Groups that lie in or on the organ and are drawn with it. */
  attached: readonly string[];
  /** They lie inside it, so the organ is drawn as glass for them to show. */
  inside?: true;
  /** A reader's name for an attached group, where the atlas's own would mislead. */
  labels?: Readonly<Record<string, string>>;
}>;

/**
 * Organs the atlas files as several groups. HRA keeps the whole brain under
 * `allenbrain` and files only the optic chiasm under `brain`; the renal
 * calyces carry no group at all. Each attached group has a page of its own too.
 */
export const COMPOSITIONS: Readonly<Record<string, Composition>> = {
  brain: {
    title: "Brain",
    main: ["allenbrain"],
    attached: ["brain"],
    labels: { brain: "Optic chiasm" },
  },
  kidney: {
    attached: ["renalpelvis", "majorcalyx", "minorcalyx", "ureter"],
    inside: true,
  },
  liver: { attached: ["liverducts", "ductsliver"], inside: true },
  gallbladder: { attached: ["gallbladderducts", "ductsgallbladder"] },
  pancreas: { attached: ["pancreasducts", "ductspancreas"], inside: true },
  lung: { attached: ["mainbronchus"], inside: true },
  larynx: { attached: ["muscleslarynx"] },
  eye: { attached: ["nerveseye", "muscleseye"] },
  knee: { attached: ["kneeligaments", "ligamentsknee", "musclesknee"] },
  uterus: { attached: ["ligamentsuterusovaries"] },
};

/** The page a group is the main part of: its own key, except the whole brain. */
export const pageKeyOfGroup = (group: string): string =>
  Object.entries(COMPOSITIONS).find(([, { main }]) => main?.includes(group))?.[0] ??
  group;

const mainGroupsOf = (key: string): readonly string[] => COMPOSITIONS[key]?.main ?? [key];

/**
 * Organs that lie along one path, in order: what something passes through
 * next. Page keys, so the brain is `brain`. Used for the Nearby chips only,
 * where they come before the organs that merely lie close by.
 */
export const PATHS: readonly (readonly string[])[] = [
  ["kidney", "renalpelvis", "ureter", "urinarybladder"],
  ["larynx", "trachea", "mainbronchus", "lung"],
  ["heart", "bloodvasculature", "lung"],
  ["liver", "gallbladder", "pancreas", "smallintestine"],
  ["mouth", "smallintestine", "largeintestine", "colon"],
  ["brain", "spinalcord", "eye"],
  ["ovary", "fallopiantube", "uterus", "vagina"],
  ["vasdeferens", "prostate", "urinarybladder"],
  ["vertebrae", "intervertebraldisk", "pelvis"],
  ["thymus", "spleen", "lymphnode"],
];

/** How many Nearby chips a page shows at most. */
export const NEARBY_MAX = 5;

/**
 * How far apart, middle to middle, two organs may lie in the atlas and still
 * be called nearby: a hand's length. The atlas bodies are about 1.7 m tall.
 */
export const NEARBY_REACH_M = 0.2;

/** The link from one of a pair back to the view of both. */
export const BOTH_SIDES = "Both sides";

export type OrganPageLink = Readonly<{ label: string; href: string }>;

export type OrganPagePart = Readonly<{
  group: string;
  label: string;
  /** How many separate pieces of it are drawn. */
  count: number;
  /** Its own page; null for the organ the page is already about. */
  href: string | null;
}>;

export type OrganPageModel = Readonly<{
  ref: OrganRef;
  title: string;
  /** The organ's own groups, which the camera frames. */
  main: readonly string[];
  /** Groups drawn with it. */
  attached: readonly string[];
  /** Some of them lie inside the organ, which is then drawn as glass. */
  glass: boolean;
  /** Every group the picture draws, the organ first. */
  parts: readonly OrganPagePart[];
  /** The other views of a pair: the other side or sides, then both together. */
  sides: readonly OrganPageLink[];
  /** The other side, what lies on the same path, then what lies closest in the atlas. */
  nearby: readonly OrganPageLink[];
  system: OrganSystem;
  /** The page it belongs to, for a part of an organ; Body when left out. */
  parent?: OrganPageLink;
}>;

const sentence = (text: string): string =>
  text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;

const sideWord = (side: Side): string => (side === "left" ? "Left" : "Right");

const sidedTitle = (label: string, side: Side | null): string =>
  side ? `${sideWord(side)} ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;

/** Whether a part belongs to the view of one side; a part without a side always does. */
const onSide = (part: AtlasPartEntry, side: Side | null): boolean =>
  side === null || part.side === null || part.side === side;

const sidesOf = (parts: readonly AtlasPartEntry[]): readonly Side[] =>
  (["left", "right"] as const).filter((side) => parts.some((part) => part.side === side));

/** The middle of several parts: the mean of their middles; null when none is known. */
const middleOf = (parts: readonly AtlasPartEntry[]): Point | null => {
  const known = parts.flatMap((part) => (part.centre ? [part.centre] : []));
  if (known.length === 0) return null;
  const mean = (axis: 0 | 1 | 2) =>
    known.reduce((sum, point) => sum + point[axis], 0) / known.length;
  return [mean(0), mean(1), mean(2)];
};

/**
 * Where an organ lies: one middle, or one for each side of a pair, since the
 * mean of two kidneys is the spine between them.
 */
const middlesOf = (parts: readonly AtlasPartEntry[]): readonly Point[] => {
  const paired = sidesOf(parts);
  const groups =
    paired.length < 2
      ? [parts]
      : paired.map((side) => parts.filter((part) => part.side === side));
  return groups.flatMap((group) => {
    const middle = middleOf(group);
    return middle ? [middle] : [];
  });
};

/** The shortest way between two organs' middles; infinite when either is unknown. */
const gap = (from: readonly Point[], to: readonly Point[]): number =>
  Math.min(
    Infinity,
    ...from.flatMap((a) =>
      to.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])),
    ),
  );

/**
 * The page for an organ on one atlas, or null when that atlas has no such
 * part, or none on the side asked for.
 */
export const organPageModel = (
  ref: OrganRef,
  entries: readonly AtlasPartEntry[],
  atlasId: AtlasId | null = null,
): OrganPageModel | null => {
  const mainGroups = mainGroupsOf(ref.key);
  const ofGroup = (group: string) => entries.filter((part) => part.group === group);
  const mainAll = mainGroups.flatMap(ofGroup);
  if (mainAll.length === 0) return null;
  const paired = sidesOf(mainAll);
  if (ref.side !== null && !paired.includes(ref.side)) return null;
  const main = mainAll.filter((part) => ref.side === null || part.side === ref.side);
  const composition = COMPOSITIONS[ref.key];
  const attachedGroups = (composition?.attached ?? []).filter((group) =>
    ofGroup(group).some((part) => onSide(part, ref.side)),
  );
  const labelOf = (key: string): string =>
    COMPOSITIONS[key]?.title ??
    entries.find((part) => part.group === mainGroupsOf(key)[0])?.label ??
    sentence(key);
  const hrefOf = (key: string, side: Side | null): string =>
    organPageHref({ key, side }, atlasId);
  /** The side to open a neighbour on: the page's own, where the neighbour has it. */
  const sideFor = (key: string): Side | null =>
    ref.side !== null && sidesOf(mainGroupsOf(key).flatMap(ofGroup)).includes(ref.side)
      ? ref.side
      : null;

  const label = labelOf(ref.key);
  const parts: OrganPagePart[] = [
    { group: mainGroups[0]!, label, count: main.length, href: null },
    ...attachedGroups.map((group) => ({
      group,
      label:
        composition?.labels?.[group] ??
        entries.find((part) => part.group === group)?.label ??
        sentence(group),
      count: ofGroup(group).filter((part) => onSide(part, ref.side)).length,
      // HRA files the optic chiasm under the brain's own key: it has no page but this one.
      href:
        pageKeyOfGroup(group) === ref.key
          ? null
          : hrefOf(pageKeyOfGroup(group), sideFor(pageKeyOfGroup(group))),
    })),
  ];

  const otherSides: OrganPageLink[] =
    paired.length < 2
      ? []
      : paired
          .filter((side) => side !== ref.side)
          .map((side) => ({
            label: sidedTitle(label, side),
            href: hrefOf(ref.key, side),
          }));
  const sides: OrganPageLink[] =
    paired.length < 2 || ref.side === null
      ? otherSides
      : [...otherSides, { label: BOTH_SIDES, href: hrefOf(ref.key, null) }];

  const has = (key: string): boolean =>
    mainGroupsOf(key).some((group) => ofGroup(group).length > 0);
  // A part the picture already names is not also nearby, as drawn.
  const elsewhere = (key: string): boolean =>
    key !== ref.key && !attachedGroups.includes(key);
  const onPaths = PATHS.filter((path) => path.includes(ref.key)).flatMap((path) => {
    const at = path.indexOf(ref.key);
    return path
      .map((key, index) => ({ key, distance: Math.abs(index - at) }))
      .filter((step) => elsewhere(step.key) && has(step.key))
      .sort((a, b) => a.distance - b.distance)
      .map((step) => step.key);
  });
  // Then the organs whose middle lies within reach of this one's, the closest first.
  const here = middlesOf(main);
  const mainOn = (key: string): readonly AtlasPartEntry[] =>
    mainGroupsOf(key)
      .flatMap(ofGroup)
      .filter((part) => onSide(part, sideFor(key)));
  const closeBy = [...new Set(entries.map((part) => pageKeyOfGroup(part.group)))]
    .filter(elsewhere)
    .flatMap((key) => {
      const away = gap(here, middlesOf(mainOn(key)));
      return away <= NEARBY_REACH_M ? [{ key, away }] : [];
    })
    .sort((a, b) => a.away - b.away)
    .map((step) => step.key);
  const nearby: OrganPageLink[] = [
    ...otherSides,
    // Everything on a side's page is on that side: "Ureter", as a picture names it.
    // Only the other side of the organ itself says which it is.
    ...[...new Set([...onPaths, ...closeBy])].map((key) => ({
      label: labelOf(key),
      href: hrefOf(key, sideFor(key)),
    })),
  ].slice(0, NEARBY_MAX);

  return {
    ref,
    title: sidedTitle(label, ref.side),
    main: mainGroups,
    attached: attachedGroups,
    glass: composition?.inside === true && attachedGroups.length > 0,
    parts,
    sides,
    nearby,
    system: main[0]!.system,
  };
};

/**
 * The pages an address without one may have meant: `brian` the brain,
 * `right-kidny` the right kidney, `small-intestine` the small intestine. Only
 * pages this atlas has; empty when no organ's name is close. `areas` are the
 * brain's areas with a page (`frontl-lobe` the frontal lobe), offered only
 * where this atlas has a brain.
 */
export const organPagesNear = (
  slug: string,
  entries: readonly AtlasPartEntry[],
  atlasId: AtlasId | null = null,
  areas: readonly Readonly<{ key: string; label: string }>[] = [],
): readonly OrganPageLink[] => {
  const written = slug.replaceAll("%20", " ").toLowerCase();
  const sided = /^(left|right)[^a-z]+(.+)$/.exec(written);
  const side = sided?.[1] === "left" || sided?.[1] === "right" ? sided[1] : null;
  const pages = [...new Set(entries.map((part) => pageKeyOfGroup(part.group)))].flatMap(
    (key) => {
      const label =
        COMPOSITIONS[key]?.title ?? entries.find((part) => part.group === key)?.label;
      return label ? [{ key, label }] : [];
    },
  );
  const brainAreas = pages.some((page) => page.key === "brain") ? areas : [];
  const near = nearestNames(sided?.[2] ?? written, [
    ...pages.map((page) => page.label),
    ...brainAreas.map((area) => area.label),
  ]);
  return [
    ...pages
      .filter((page) => near.includes(page.label))
      .flatMap(({ key }) => {
        const model =
          organPageModel({ key, side }, entries, atlasId) ??
          organPageModel({ key, side: null }, entries, atlasId);
        return model
          ? [{ label: model.title, href: organPageHref(model.ref, atlasId) }]
          : [];
      }),
    ...brainAreas
      .filter((area) => near.includes(area.label))
      .map(({ key, label }) => ({
        label,
        href: organPageHref({ key, side: null }, atlasId),
      })),
  ];
};

/** The HRA atlases, the one asked for first: BodyParts3D has no single organs. */
export const organAtlasOrder = (asked: AtlasId | null): readonly AtlasId[] => {
  const hra = ATLAS_IDS.filter((id) => ATLASES[id].scheme === "hra");
  return asked !== null && hra.includes(asked)
    ? [asked, ...hra.filter((id) => id !== asked)]
    : hra;
};

/** What the picture needs of a page. */
export type OrganPageView = Pick<OrganPageModel, "main" | "attached" | "ref" | "glass">;

/** Whether a drawn part belongs on a page: one of its groups, on its side. */
export const partOnPage = (
  page: OrganPageView,
  part: Readonly<{ group: string | null; name: string }>,
  side: Side | null,
): "main" | "attached" | null => {
  if (part.group === null) return null;
  const sided = page.ref.side === null || side === null || side === page.ref.side;
  if (page.main.includes(part.group)) {
    // The organ itself is one of a pair: only the side asked for.
    return page.ref.side === null || side === page.ref.side ? "main" : null;
  }
  return page.attached.includes(part.group) && sided ? "attached" : null;
};
