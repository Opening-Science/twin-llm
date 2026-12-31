/**
 * Finds papers and guideline passages to read next to a map link. The search
 * returns its nearest passages whatever they are about, so they come back
 * apart from the link and are never its sources. The search gets a
 * topic built from the two dots' plain labels, never a value: dots hold no
 * values, and the topic passes the live tools' own check (no number outside a
 * gene symbol or a reviewed topic, no date, no identifier) with rsIDs refused,
 * so a search cannot show which variants the person carries. The search
 * itself is a port: `papers-search.ts` wires the local guideline search we
 * already have. Population links get none.
 */
import {
  checkSearchTerms,
  type QueryRefusalReason,
} from "@/packages/live-sources/query-check";

import type { MapDot, MapLink, MapSource } from "./shape";

export type PaperHit = Readonly<{
  title: string;
  year: number | null;
  doi: string | null;
  url: string | null;
  /** "Guideline" or "Paper", shown before the title. */
  kind: "Guideline" | "Paper";
  passage: string | null;
}>;

export type PaperSearch = (topic: string) => Promise<readonly PaperHit[]>;

/** One passage's document, for a "Related reading" list. */
export type RelatedReading = MapSource & Readonly<{ passage: string | null }>;

export type RelatedResult =
  | Readonly<{ ok: true; related: readonly RelatedReading[] }>
  | Readonly<{ ok: false; reason: QueryRefusalReason | "population" | "no-dots" }>;

export const MAX_RELATED = 3;

/** The search topic for a link: the two dots' labels, in plain words. */
export const paperTopic = (from: MapDot, to: MapDot): string =>
  `${from.label} ${to.label}`.replace(/\s+/g, " ").trim();

const refOf = (hit: PaperHit): string | null =>
  hit.doi ? `https://doi.org/${hit.doi}` : hit.url && hit.url.length > 0 ? hit.url : null;

const sourceOf = (hit: PaperHit, ref: string): MapSource => ({
  label: `${hit.kind}: ${hit.title}${hit.year === null ? "" : ` (${hit.year})`}`,
  ref,
});

export const relatedReading = async (
  link: MapLink,
  dots: readonly MapDot[],
  search: PaperSearch,
): Promise<RelatedResult> => {
  if (link.kind === "population") return { ok: false, reason: "population" };
  const from = dots.find((dot) => dot.id === link.from);
  const to = dots.find((dot) => dot.id === link.to);
  if (from === undefined || to === undefined) return { ok: false, reason: "no-dots" };

  const topic = paperTopic(from, to);
  const check = checkSearchTerms(topic, { genomeInTurn: true });
  if (!check.ok) return { ok: false, reason: check.reason };

  const known = new Set(link.sources.map((source) => source.ref));
  const related: RelatedReading[] = [];
  for (const hit of await search(topic)) {
    if (related.length === MAX_RELATED) break;
    const ref = refOf(hit);
    if (ref === null || known.has(ref)) continue;
    known.add(ref);
    related.push({ ...sourceOf(hit, ref), passage: hit.passage });
  }
  return { ok: true, related };
};
