import "server-only";

import { database } from "@/infrastructure/database";

import type { AccessRow, AccessTotal } from "./access-view";

/**
 * The audit chain's rows of one person, for "Who read your data" on
 * Customize · Privacy. Names, times and row counts only: the digests, the
 * subject and the session stay in the table.
 */

/** One line per kind of event, over every row of the person. */
export const accessTotalsOf = async (actor: string): Promise<readonly AccessTotal[]> => {
  const groups = await database().auditEvent.groupBy({
    by: ["tool"],
    where: { actor },
    _count: { _all: true },
    _sum: { rowCount: true },
    _min: { ts: true },
    _max: { ts: true },
  });
  return groups.map((group) => ({
    tool: group.tool,
    events: group._count._all,
    rows: group._sum.rowCount ?? 0,
    first: group._min.ts,
    last: group._max.ts,
  }));
};

/** The person's newest rows, newest first. */
export const latestAccessOf = async (
  actor: string,
  take: number,
): Promise<readonly AccessRow[]> =>
  database().auditEvent.findMany({
    where: { actor },
    orderBy: { seq: "desc" },
    select: { seq: true, ts: true, tool: true, rowCount: true },
    take,
  });
