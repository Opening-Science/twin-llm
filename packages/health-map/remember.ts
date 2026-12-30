import { randomUUID } from "node:crypto";

import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import {
  MAP_VIEWS,
  healthMap,
  mapDot,
  mapLink,
  mapProblems,
  type HealthMap,
  type MapDot,
  type MapLink,
} from "./shape";

/**
 * Remember it: a model proposes a new link, and at most two new dots for its
 * ends. Nothing is saved: the proposal waits in memory until the person
 * accepts or rejects it, and only `accept` (the person's action, never a tool)
 * puts it on the map. Storage is a later step with its own approval.
 *
 * Every source must be one a tool returned in this conversation (`knownRef`),
 * so a model cannot invent a paper or a record to back its suggestion.
 */

export const rememberInput = z
  .object({
    from: z.string().trim().min(1).max(80),
    to: z.string().trim().min(1).max(80),
    /** A model may suggest what the data or research shows, never a population link. */
    kind: z.enum(["measured", "research"]),
    text: z.string().trim().min(1).max(400),
    sources: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(200),
            ref: z.string().trim().min(1).max(500),
          })
          .strict(),
      )
      .min(1),
    window: z
      .object({ start: z.iso.date(), end: z.iso.date() })
      .strict()
      .nullable()
      .default(null),
    confidence: z
      .object({
        level: z.enum(["low", "medium", "high"]),
        reason: z.string().trim().min(1).max(300),
      })
      .strict(),
    /** New dots for ends that are not on the map yet. */
    newDots: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(80),
            label: z.string().trim().min(1).max(80),
            views: z.array(z.enum(MAP_VIEWS)).min(1),
          })
          .strict(),
      )
      .max(2)
      .default([]),
  })
  .strict();
export type RememberInput = z.infer<typeof rememberInput>;

export type Proposal = Readonly<{
  id: string;
  link: MapLink;
  newDots: readonly MapDot[];
}>;

export type Proposed =
  | Readonly<{
      proposed: true;
      id: string;
      waitsFor: "the person";
      link: MapLink;
      newDots: readonly MapDot[];
    }>
  | Readonly<{ proposed: false; problems: readonly string[] }>;

export type ProposedBy = Readonly<{
  model: string;
  today: string;
  /** True when a tool returned this ref in this conversation. */
  knownRef: (ref: string) => boolean;
}>;

export type ProposalStore = Readonly<{
  /** Checks a model's suggestion against the map and keeps it, unaccepted. */
  propose: (map: HealthMap, input: RememberInput, by: ProposedBy) => Proposed;
  waiting: () => readonly Proposal[];
  /** The person's yes: a new map with the proposal on it, accepted. */
  accept: (map: HealthMap, id: string) => HealthMap;
  /** The person's no: the proposal is dropped. */
  reject: (id: string) => boolean;
}>;

/**
 * The new dots a proposal still adds to `map`. A dot already on the map in
 * exactly the same form is reused; one with the same id but a different form
 * is a problem.
 */
const newDotsFor = (
  map: HealthMap,
  dots: readonly MapDot[],
): Readonly<{ add: MapDot[]; problems: string[] }> => {
  const add: MapDot[] = [];
  const problems: string[] = [];
  for (const dot of dots) {
    const there = map.dots.find((mine) => mine.id === dot.id);
    if (there === undefined) add.push(dot);
    else if (!isDeepStrictEqual(there, dot)) {
      problems.push(`a different dot "${dot.id}" is already on the map`);
    }
  }
  return { add, problems };
};

export const createProposalStore = (): ProposalStore => {
  const proposals = new Map<string, Proposal>();
  return {
    propose: (map, input, by) => {
      const unknown = input.sources.filter((source) => !by.knownRef(source.ref));
      if (unknown.length > 0) {
        return {
          proposed: false,
          problems: unknown.map(
            (source) =>
              `The source "${source.ref}" was not returned by a tool in this conversation, so it cannot back a link.`,
          ),
        };
      }
      const dots = newDotsFor(
        map,
        input.newDots.map((dot) => mapDot.parse({ ...dot, codes: [], organ: null })),
      );
      if (dots.problems.length > 0) return { proposed: false, problems: dots.problems };
      // A random id, so it never repeats a link already on the map or a
      // proposal from an earlier store.
      const candidate = mapLink.safeParse({
        id: `suggested-${randomUUID()}`,
        from: input.from,
        to: input.to,
        kind: input.kind,
        accepted: false,
        suggestedBy: by.model,
        text: input.text,
        sources: input.sources,
        at: by.today,
        window: input.window,
        confidence: input.confidence,
      });
      if (!candidate.success) {
        return {
          proposed: false,
          problems: candidate.error.issues.map((issue) => issue.message),
        };
      }
      const problems = mapProblems({
        dots: [...map.dots, ...dots.add],
        links: [...map.links, candidate.data],
      });
      if (problems.length > 0) return { proposed: false, problems };
      const id = candidate.data.id;
      proposals.set(id, { id, link: candidate.data, newDots: dots.add });
      return {
        proposed: true,
        id,
        waitsFor: "the person",
        link: candidate.data,
        newDots: dots.add,
      };
    },
    waiting: () => [...proposals.values()],
    accept: (map, id) => {
      const proposal = proposals.get(id);
      if (proposal === undefined) throw new Error(`no proposal "${id}" is waiting`);
      // Another accepted proposal may have brought the same dot meanwhile.
      const dots = newDotsFor(map, proposal.newDots);
      if (dots.problems.length > 0) throw new Error(dots.problems.join("; "));
      const accepted = healthMap.parse({
        dots: [...map.dots, ...dots.add],
        links: [...map.links, { ...proposal.link, accepted: true }],
      });
      proposals.delete(id);
      return accepted;
    },
    reject: (id) => proposals.delete(id),
  };
};
