import { TWIN_FOCUS_ORGANS, type TwinFocusOrgan } from "@/packages/anatomy/twin-focus";
import { formatDate } from "@/infrastructure/format-measure";
import {
  MAP_VIEWS,
  MAX_OPEN_DOTS,
  type HealthMap,
  type LinkKind,
  type MapDot,
  type MapLink,
  type MapView,
} from "@/packages/health-map/shape";

/**
 * The health map screen (docs/health-map.md), as pure functions: which view
 * and dots open, and the words for each link. Where each dot and label sits
 * is drawing.ts. Dots hold no values; numbers stay in the record.
 *
 * Unlike the models' Open the map, the screen also shows links a model only
 * suggested, marked "Suggested, not accepted", so the person can accept or
 * dismiss them. Accepting keeps the link's kind.
 */

export const HEALTH_MAP_TITLE = "Health map";
export const HEALTH_MAP_HREF = "/health-map";

export const HEALTH_MAP_LINE =
  "Pick a question to see what goes with what, how much, and what to look at next.";

/** Every value on the page is synthetic until the map reads a real record. */
export const SYNTHETIC_NOTE = "These are a synthetic person's values, not yours.";

export const VIEW_LABELS: Readonly<Record<MapView, string>> = {
  daily: "Daily life",
  body: "Body",
  genes: "Genes",
  population: "Population",
};

/** The views the screen opens today; the others stay out of the row until they exist. */
export const READY_VIEWS: readonly MapView[] = ["daily", "body"];

export const KIND_WORDS: Readonly<Record<LinkKind, string>> = {
  measured: "Measured in the data",
  research: "From research",
  population: "Population estimate",
  person: "Added by you",
};

export const SUGGESTED_WORDS = "Suggested, not accepted";

export const CONFIDENCE_WORDS = {
  low: "Not very sure",
  medium: "Fairly sure",
  high: "Quite sure",
} as const;

/** The view a link asks for, or Daily life when it names none we open yet. */
export const parseView = (value: string | undefined): MapView =>
  READY_VIEWS.find((view) => view === value) ?? "daily";

/** A twin organ key, or null for a missing or unknown one: then the page just opens. */
export const parseOrgan = (value: string | undefined): TwinFocusOrgan | null =>
  TWIN_FOCUS_ORGANS.find((organ) => organ === value) ?? null;

export const viewHref = (view: MapView, organ: TwinFocusOrgan | null = null): string =>
  `${HEALTH_MAP_HREF}?view=${view}${organ === null ? "" : `&organ=${organ}`}`;

export type ScreenView = Readonly<{
  view: MapView;
  dots: readonly MapDot[];
  /** Every link between the shown dots, suggested ones included. */
  links: readonly MapLink[];
  /** Dots in this view left out to keep it to twelve. */
  leftOut: number;
}>;

/**
 * The dots a view opens with: those of the organ asked for first, then the
 * best-linked, at most twelve, in the map's own order so the drawing stays
 * put; and every link, suggested or accepted, between them.
 */
export const screenView = (
  map: HealthMap,
  view: MapView,
  organ: TwinFocusOrgan | null = null,
): ScreenView => {
  const inView = map.dots.filter((dot) => dot.views.includes(view));
  const degree = (dot: MapDot) =>
    map.links.filter((link) => link.from === dot.id || link.to === dot.id).length;
  const ranked = [...inView].sort(
    (a, b) =>
      Number(b.organ === organ && organ !== null) -
        Number(a.organ === organ && organ !== null) || degree(b) - degree(a),
  );
  const keep = new Set(ranked.slice(0, MAX_OPEN_DOTS).map((dot) => dot.id));
  const links = map.links.filter((link) => keep.has(link.from) && keep.has(link.to));
  // A dot with no line in this view says nothing, so it stays out.
  const dots = inView.filter(
    (dot) =>
      keep.has(dot.id) &&
      links.some((link) => link.from === dot.id || link.to === dot.id),
  );
  return {
    view,
    dots,
    links,
    leftOut: inView.length - keep.size,
  };
};

/** A label in at most two lines of about fourteen letters, split between words. */
export const labelLines = (label: string, width = 14): readonly string[] => {
  const all = label.split(/\s+/);
  const words = [...all];
  const first: string[] = [];
  while (words.length > 0 && [...first, words[0]].join(" ").length <= width) {
    first.push(words.shift() as string);
  }
  if (first.length === 0) first.push(words.shift() as string);
  if (words.length === 0) return [first.join(" ")];
  // When the second line would run past the width, split where the longer
  // line is shortest: "Heart rate / variability", not "Heart / rate variability".
  const longest = (at: number) =>
    Math.max(all.slice(0, at).join(" ").length, all.slice(at).join(" ").length);
  const at =
    words.join(" ").length <= width
      ? first.length
      : all
          .map((_, index) => index + 1)
          .slice(0, -1)
          .reduce((best, each) => (longest(each) < longest(best) ? each : best));
  return [all.slice(0, at).join(" "), all.slice(at).join(" ")];
};

/** The line style a link is drawn with: its evidence, or faint while only suggested. */
export const lineStyle = (
  link: Pick<MapLink, "kind" | "accepted">,
): LinkKind | "suggested" => (link.accepted ? link.kind : "suggested");

/** The link's name in the list: its two dots' labels. */
export const linkTitle = (link: MapLink, dots: readonly MapDot[]): string => {
  const label = (id: string) => dots.find((dot) => dot.id === id)?.label ?? id;
  return `${label(link.from)} and ${label(link.to)}`;
};

/**
 * A list row's sentence: the first sentence of the link's own text, which
 * says the condition and the direction ("After late training, sleep was
 * shorter."), so the amount beside it cannot be misread. Nothing is added.
 */
export const rowSentence = (link: Pick<MapLink, "text">): string => {
  const first = /^.*?[.!?](?=\s|$)/.exec(link.text.trim());
  return (first?.[0] ?? link.text).trim();
};

/** Where it comes from, in the list's second line. */
export const linkKindWords = (link: Pick<MapLink, "kind" | "accepted">): string =>
  link.accepted ? KIND_WORDS[link.kind] : `${SUGGESTED_WORDS} · ${KIND_WORDS[link.kind]}`;

/** Its dates: when it was made and, when known, the period its data covers. */
export const linkDateWords = (link: Pick<MapLink, "at" | "window">): string => {
  const made = `Dated ${formatDate(link.at)}`;
  if (link.window === null) return made;
  const { start, end } = link.window;
  return start === end
    ? `${made} · covers ${formatDate(start)}`
    : `${made} · covers ${formatDate(start)} to ${formatDate(end)}`;
};

/** How sure it is, with the reason. */
export const confidenceWords = (link: Pick<MapLink, "confidence">): string =>
  `${CONFIDENCE_WORDS[link.confidence.level]}: ${link.confidence.reason}`;

/** A source shown as a link only when its ref is a web address or a DOI. */
export const sourceHref = (ref: string): string | null => {
  if (/^https?:\/\//.test(ref)) return ref;
  const doi = /^(?:doi:)?(10\.\d{4,9}\/\S+)$/.exec(ref);
  return doi === null ? null : `https://doi.org/${doi[1]}`;
};

/** What the person decided on this page about suggested links; nothing is saved yet. */
export type Decisions = Readonly<{
  accepted: ReadonlySet<string>;
  dismissed: ReadonlySet<string>;
}>;

export const NO_DECISIONS: Decisions = { accepted: new Set(), dismissed: new Set() };

/** The links with the page's decisions applied: accepted ones keep their kind. */
export const decided = (links: readonly MapLink[], decisions: Decisions): MapLink[] =>
  links
    .filter((link) => !decisions.dismissed.has(link.id))
    .map((link) =>
      decisions.accepted.has(link.id) ? { ...link, accepted: true } : link,
    );

export const ACCEPT_WORDS = "Accept";
export const DISMISS_WORDS = "Dismiss";
export const UNDO_WORDS = "Undo";
export const PAGE_ONLY_NOTE =
  "For now your choice holds on this page only; nothing is saved.";

export type CardPick = Readonly<{ title: string; line: string; href: string }>;

/**
 * The dashboard's one thing worth looking at: a link waiting for the person
 * first, otherwise the newest link measured in their data, otherwise none.
 */
export const cardPick = (map: HealthMap): CardPick | null => {
  const viewOf = (link: MapLink): MapView => {
    const dot = map.dots.find((each) => each.id === link.from);
    return READY_VIEWS.find((view) => dot?.views.includes(view)) ?? "daily";
  };
  const title = (link: MapLink) => linkTitle(link, map.dots);
  const waiting = map.links.find((link) => !link.accepted);
  if (waiting !== undefined) {
    return {
      title: `A suggested link waits for you: ${title(waiting)}`,
      line: "A model suggested it. It stays faint and unused until you accept it.",
      href: viewHref(viewOf(waiting)),
    };
  }
  const newest = map.links
    .filter((link) => link.kind === "measured")
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (newest === undefined) return null;
  return {
    title: `Newest in your data: ${title(newest)}`,
    line: newest.text,
    href: viewHref(viewOf(newest)),
  };
};

/**
 * What a link must say (plans/health-map-plan.md): what was seen, how much,
 * and what to look at next. `size` and `next` are optional fields of the
 * shared shape, agreed with the Language model chat; where a link has no
 * size, the screen says so rather than inventing one.
 */
export type LinkNext = Readonly<{
  text: string;
  sources: readonly Readonly<{ label: string; ref: string }>[];
  openQuestion: boolean;
}>;
export type LinkMeaning = Readonly<{ size: string | null; next: LinkNext | null }>;

/** The link's size and next step, read through the agreed optional fields. */
export const meaningOf = (link: MapLink): LinkMeaning => {
  return { size: link.size ?? null, next: link.next ?? null };
};

/** The next step in words; "Worth looking at next" already says it is a suggestion. */
export const nextWords = (next: LinkNext): string => next.text;

export const SIZE_MISSING = "How much: not in the data yet.";
/** A research or population link's source, not the person's data, gives no figure. */
export const SIZE_NOT_GIVEN = "How much: the source gives no figure.";
export const sizeWords = (meaning: LinkMeaning, kind: MapLink["kind"]): string => {
  if (meaning.size !== null) return `How much: ${meaning.size}`;
  return kind === "research" || kind === "population" ? SIZE_NOT_GIVEN : SIZE_MISSING;
};
/**
 * What stands beside a drawn amount: "12 days against 29" from "38 minutes
 * shorter (12 days against 29)". The whole size when the drawing has no room
 * for the amount, so no figure is lost, and null when nothing is left to add.
 */
export const sizeDetail = (link: MapLink): string | null => {
  const meaning = meaningOf(link);
  if (meaning.size === null) return sizeWords(meaning, link.kind);
  if (shortAmount(link) === null) return meaning.size;
  return /\(([^()]*)\)\s*$/.exec(meaning.size)?.[1] ?? null;
};

/** "38 minutes shorter (12 days against 29)" as "38 min shorter": short enough for a line. */
export const shortAmount = (link: MapLink): string | null => {
  const size = meaningOf(link).size;
  if (size === null) return null;
  const short = size
    .replace(/\s*\(.*\)\s*$/, "")
    .replace(/\bbeats per minute\b/g, "bpm")
    .replace(/\bminutes?\b/g, "min")
    .trim();
  return short.length > 0 && short.length <= 24 ? short : null;
};
export const NEXT_LABEL = "Worth looking at next";

export const SEE_MAP_WORDS = "See it as a map";
export const HIDE_MAP_WORDS = "Hide the map";

/** The views in the row: only those that open today, until the others exist. */
export const MAP_VIEWS_IN_ORDER: readonly MapView[] = MAP_VIEWS.filter((view) =>
  READY_VIEWS.includes(view),
);
