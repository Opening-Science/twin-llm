import { z } from "zod";

import { usableLinks, type HealthMap, type MapDot, type MapLink } from "./shape";

/**
 * Connect two things: the shortest path between two dots over accepted links,
 * and what supports each step. Links are walked both ways, since a measured
 * link only says the two were seen together. Unaccepted links are never
 * walked, so a model's suggestion cannot carry an answer.
 */

/** Longer chains say little; the path stops here. */
export const MAX_PATH_STEPS = 4;

export const connectInput = z
  .object({
    /** A dot id or its label. */
    from: z.string().trim().min(1).max(80),
    to: z.string().trim().min(1).max(80),
  })
  .strict();
export type ConnectInput = z.infer<typeof connectInput>;

export type PathStep = Readonly<{
  from: string;
  to: string;
  link: Pick<
    MapLink,
    "id" | "kind" | "text" | "sources" | "at" | "window" | "confidence" | "size" | "next"
  >;
}>;

export type Connection =
  | Readonly<{ found: true; from: MapDot; to: MapDot; steps: readonly PathStep[] }>
  | Readonly<{ found: false; reason: string }>;

const findDot = (map: HealthMap, key: string): MapDot | undefined => {
  const wanted = key.trim().toLowerCase();
  return (
    map.dots.find((dot) => dot.id === key.trim()) ??
    map.dots.find((dot) => dot.label.toLowerCase() === wanted)
  );
};

export const connect = (map: HealthMap, input: ConnectInput): Connection => {
  const from = findDot(map, input.from);
  const to = findDot(map, input.to);
  if (from === undefined)
    return { found: false, reason: `"${input.from}" is not on the map.` };
  if (to === undefined)
    return { found: false, reason: `"${input.to}" is not on the map.` };
  if (from.id === to.id) return { found: false, reason: "Those are the same thing." };

  const links = usableLinks(map.links);
  // Breadth first, so the first path found is a shortest one.
  const cameBy = new Map<string, MapLink | null>([[from.id, null]]);
  let frontier = [from.id];
  for (let depth = 0; depth < MAX_PATH_STEPS && !cameBy.has(to.id); depth += 1) {
    const next: string[] = [];
    for (const here of frontier) {
      for (const link of links) {
        const other =
          link.from === here ? link.to : link.to === here ? link.from : undefined;
        if (other !== undefined && !cameBy.has(other)) {
          cameBy.set(other, link);
          next.push(other);
        }
      }
    }
    frontier = next;
  }
  if (!cameBy.has(to.id)) {
    return {
      found: false,
      reason: `No accepted links join ${from.label} and ${to.label} within ${MAX_PATH_STEPS} steps.`,
    };
  }

  const label = (id: string) => map.dots.find((dot) => dot.id === id)?.label ?? id;
  const steps: PathStep[] = [];
  for (let here = to.id, link = cameBy.get(here); link; link = cameBy.get(here)) {
    const previous = link.from === here ? link.to : link.from;
    const { id, kind, text, sources, at, window, confidence, size, next } = link;
    steps.unshift({
      from: label(previous),
      to: label(here),
      link: {
        id,
        kind,
        text,
        sources,
        at,
        window,
        confidence,
        size: size ?? null,
        next: next ?? null,
      },
    });
    here = previous;
  }
  return { found: true, from, to, steps };
};
