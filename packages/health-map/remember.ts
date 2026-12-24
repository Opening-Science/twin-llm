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
 * accepts or rejects it, and only `acceptProposal` (the person's action, never
 * a tool) puts it on the map. Storage is a later step with its own approval.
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

export type ProposalStore = Readonly<{
  /** Checks a model's suggestion against the map and keeps it, unaccepted. */
  propose: (
    map: HealthMap,
    input: RememberInput,
    by: Readonly<{ model: string; today: string }>,
  ) => Proposed;
  waiting: () => readonly Proposal[];
  /** The person's yes: a new map with the proposal on it, accepted. */
  accept: (map: HealthMap, id: string) => HealthMap;
  /** The person's no: the proposal is dropped. */
  reject: (id: string) => boolean;
}>;

export const createProposalStore = (): ProposalStore => {
  const proposals = new Map<string, Proposal>();
  let next = 1;
  return {
    propose: (map, input, by) => {
      const newDots = input.newDots.map((dot) =>
        mapDot.parse({ ...dot, codes: [], organ: null }),
      );
      const candidate = mapLink.safeParse({
        id: `suggested-${next}`,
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
        dots: [...map.dots, ...newDots],
        links: [...map.links, candidate.data],
      });
      if (problems.length > 0) return { proposed: false, problems };
      const id = candidate.data.id;
      next += 1;
      proposals.set(id, { id, link: candidate.data, newDots });
      return {
        proposed: true,
        id,
        waitsFor: "the person",
        link: candidate.data,
        newDots,
      };
    },
    waiting: () => [...proposals.values()],
    accept: (map, id) => {
      const proposal = proposals.get(id);
      if (proposal === undefined) throw new Error(`no proposal "${id}" is waiting`);
      const accepted = healthMap.parse({
        dots: [...map.dots, ...proposal.newDots],
        links: [...map.links, { ...proposal.link, accepted: true }],
      });
      proposals.delete(id);
      return accepted;
    },
    reject: (id) => proposals.delete(id),
  };
};
