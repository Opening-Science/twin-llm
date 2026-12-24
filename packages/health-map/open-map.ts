import { z } from "zod";

import { namesFor } from "./everyday-names";
import {
  MAP_VIEWS,
  MAX_OPEN_DOTS,
  usableLinks,
  type HealthMap,
  type MapDot,
  type MapLink,
  type MapView,
} from "./shape";

/**
 * Open the map: the small part of a person's map that fits one question, at
 * most 12 dots, with the accepted links between them. When no dot fits the
 * question, it says so and returns no dots, so an answer is never built on
 * unrelated ones. A view that would open with fewer than 6 dots is filled with
 * the view's best-linked dots, listed apart in `context`. Unaccepted links are
 * never returned and never used to pick dots.
 */

/** A view opens with at least this many dots when it has them. */
export const MIN_OPEN_DOTS = 6;

export const openMapInput = z
  .object({
    question: z.string().trim().min(1).max(2000),
    view: z.enum(MAP_VIEWS).optional(),
    /** Dot ids to start from, when the question is about something on screen. */
    dots: z.array(z.string().trim().min(1).max(80)).max(MAX_OPEN_DOTS).optional(),
  })
  .strict();
export type OpenMapInput = z.infer<typeof openMapInput>;

export type OpenedLink = Pick<
  MapLink,
  | "id"
  | "from"
  | "to"
  | "kind"
  | "text"
  | "sources"
  | "at"
  | "window"
  | "confidence"
  | "size"
  | "next"
>;

export type OpenedMap = Readonly<{
  /** False when no dot fits the question: then `dots` and `links` are empty. */
  matched: boolean;
  /** Ids of the dots the question names, before neighbours and context. */
  fits: readonly string[];
  /** Why nothing was opened, when `matched` is false. */
  note: string | null;
  view: MapView;
  dots: readonly MapDot[];
  links: readonly OpenedLink[];
  /** The links as plain sentences, for phones and screen readers. */
  linkList: readonly string[];
  /** Ids of dots added only as context, not because they fit the question. */
  context: readonly string[];
  /** Dots in this view that were left out to keep it small. */
  leftOut: number;
  /** Ids asked for that are not in the map. */
  unknown: readonly string[];
}>;

const STOP_WORDS: ReadonlySet<string> = new Set([
  "am",
  "an",
  "as",
  "at",
  "be",
  "by",
  "do",
  "go",
  "if",
  "in",
  "is",
  "it",
  "me",
  "my",
  "no",
  "of",
  "on",
  "or",
  "so",
  "to",
  "up",
  "us",
  "we",
  "about",
  "after",
  "and",
  "are",
  "but",
  "can",
  "could",
  "did",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "how",
  "into",
  "know",
  "low",
  "lower",
  "more",
  "much",
  "not",
  "the",
  "than",
  "that",
  "this",
  "was",
  "week",
  "were",
  "what",
  "when",
  "which",
  "why",
  "with",
  "you",
  "your",
]);

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word));

/** Two words match when one starts the other and the shared part is 4+ letters. */
const wordsMatch = (a: string, b: string): boolean =>
  a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * How well a dot fits the question: for each of its names whose words all
 * appear in the question, the number of those words. So "heart rate" counts
 * two for resting heart rate, and "heart" one for the heart.
 */
const score = (dot: MapDot, asked: readonly string[]): number =>
  namesFor(dot)
    .map(words)
    .filter(
      (name) =>
        name.length > 0 &&
        name.every((mine) => asked.some((word) => wordsMatch(word, mine))),
    )
    .reduce((total, name) => total + name.length, 0);

const mostCommonView = (dots: readonly MapDot[]): MapView | undefined => {
  const counts = new Map<MapView, number>();
  for (const dot of dots)
    for (const view of dot.views) counts.set(view, (counts.get(view) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

const toOpened = ({
  id,
  from,
  to,
  kind,
  text,
  sources,
  at,
  window,
  confidence,
  size,
  next,
}: MapLink): OpenedLink => ({
  id,
  from,
  to,
  kind,
  text,
  sources,
  at,
  window,
  confidence,
  size: size ?? null,
  next: next ?? null,
});

export const openMap = (map: HealthMap, input: OpenMapInput): OpenedMap => {
  const byId = new Map(map.dots.map((dot) => [dot.id, dot]));
  const asked = input.dots ?? [];
  const named = asked.flatMap((id) => byId.get(id) ?? []);
  const unknown = asked.filter((id) => !byId.has(id));
  const questionWords = words(input.question);
  const matched = map.dots
    .map((dot) => ({ dot, score: score(dot, questionWords) }))
    .filter(({ score: s }) => s > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ dot }) => dot);

  const view = input.view ?? mostCommonView([...named, ...matched]) ?? "daily";
  const inView = (dot: MapDot) => dot.views.includes(view);
  const links = usableLinks(map.links);
  const degree = (dot: MapDot) =>
    links.filter((link) => link.from === dot.id || link.to === dot.id).length;

  const chosen: MapDot[] = [];
  const add = (dot: MapDot) => {
    if (chosen.length < MAX_OPEN_DOTS && !chosen.includes(dot)) chosen.push(dot);
  };
  named.forEach(add);
  matched.filter(inView).forEach(add);
  const direct = chosen.map((dot) => dot.id);
  // Direct neighbours over accepted links, inside the view: one step only, so
  // a question does not pull in everything that is linked to anything.
  for (let i = 0; i < direct.length && chosen.length < MAX_OPEN_DOTS; i += 1) {
    const here = direct[i];
    for (const link of links) {
      const other =
        link.from === here ? link.to : link.to === here ? link.from : undefined;
      const dot = other === undefined ? undefined : byId.get(other);
      if (dot !== undefined && inView(dot)) add(dot);
    }
  }
  if (chosen.length === 0) {
    return {
      matched: false,
      fits: [],
      note: "Nothing on the map fits this question.",
      view,
      dots: [],
      links: [],
      linkList: [],
      context: [],
      leftOut: map.dots.filter(inView).length,
      unknown,
    };
  }
  const fits = chosen.length;
  if (chosen.length < MIN_OPEN_DOTS) {
    map.dots
      .filter(inView)
      .sort((a, b) => degree(b) - degree(a))
      .forEach((dot) => {
        if (chosen.length < MIN_OPEN_DOTS) add(dot);
      });
  }

  const shown = new Set(chosen.map((dot) => dot.id));
  const opened = links.filter((link) => shown.has(link.from) && shown.has(link.to));
  const label = (id: string) => byId.get(id)?.label ?? id;
  return {
    matched: true,
    fits: direct,
    note: null,
    view,
    dots: chosen,
    links: opened.map(toOpened),
    linkList: opened.map(
      (link) =>
        `${label(link.from)} and ${label(link.to)}: ${link.text}` +
        (link.size ? ` (${link.size})` : ""),
    ),
    context: chosen.slice(fits).map((dot) => dot.id),
    leftOut: map.dots.filter((dot) => inView(dot) && !shown.has(dot.id)).length,
    unknown,
  };
};
