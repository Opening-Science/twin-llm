/**
 * The pure checks of `bun run db:release-upgrade` (#1056): what a database
 * made and filled by the last release must still hold after this checkout
 * upgrades it. Table names and counts only; never a value.
 */
import type { DatabaseState } from "../vault/ci-migrate-checks";

/** Each table the release filled is still there, with the same number of rows. */
export const upgradeProblems = (
  before: DatabaseState,
  after: DatabaseState,
): readonly string[] => {
  const seeded = Object.entries(before).filter(([, table]) => table.rows > 0);
  if (seeded.length === 0) return ["the release stored nothing to upgrade"];
  return seeded.flatMap(([name, table]) => {
    const now = after[name];
    if (now === undefined) return [`${name}: gone after the upgrade`];
    if (now.rows !== table.rows)
      return [`${name}: ${String(table.rows)} row(s) before, ${String(now.rows)} after`];
    return [];
  });
};

export type ReadResult = Readonly<{
  /** Datasets in the upgraded `personal_datasets`. */
  stored: number;
  /** Datasets the app's own store lists for the person. */
  listed: number;
  /** Listed datasets that say they hold no rows. */
  empty: number;
  /** Observations the app's own page read returns. */
  observations: number;
  /** Models whose first row the current client could not read. */
  unreadable: readonly string[];
}>;

/** The upgraded database reads through this checkout's own code. */
export const readProblems = (read: ReadResult): readonly string[] => [
  ...read.unreadable.map((model) => `${model}: the current client cannot read it`),
  ...(read.listed === read.stored
    ? []
    : [
        `the app lists ${String(read.listed)} dataset(s) of ${String(read.stored)} stored`,
      ]),
  ...(read.empty > 0 ? [`${String(read.empty)} dataset(s) list no rows`] : []),
  ...(read.observations > 0 ? [] : ["the app reads no observations"]),
];
