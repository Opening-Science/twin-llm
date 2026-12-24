/**
 * `bun run db:release-upgrade <before.json> <after.json>` (CI job
 * `release-upgrade`, #1056, docs/storage.md "Your data across releases"):
 * the last step of the check that a database made by the last release still
 * opens and reads after this checkout upgrades it.
 *
 * The job before this has the last release make a throwaway database, fill it
 * with its own made-up imports and chat (`scripts/vault/ci-db.ts seed`), save
 * its table counts (`ci-db.ts state`, before.json), upgrade it with this
 * checkout's `db:upgrade` and save the counts again (after.json). This then
 * checks that no table the release filled lost a row, that every model of
 * this checkout's client reads, and that the app's own store lists every
 * dataset and reads its observations.
 *
 * Synthetic made-up rows only, on a throwaway database. Prints table and
 * model names and counts; never a value.
 */
import { readFileSync } from "node:fs";

import { Prisma } from "../../generated/prisma/client";
import { ensureAppUser } from "../../infrastructure/current-user";
import { database } from "../../infrastructure/database";
import { serverEnv } from "../../infrastructure/env";
import {
  personalDataStore,
  readPersonalObservationPage,
} from "../../infrastructure/personal-data-store";
import type { DatabaseState } from "../vault/ci-migrate-checks";
import { type ReadResult, readProblems, upgradeProblems } from "./release-upgrade-checks";

const stateFrom = (path: string): DatabaseState =>
  JSON.parse(readFileSync(path, "utf8")) as DatabaseState;

type Delegate = Readonly<{ findFirst: (args: object) => Promise<unknown> }>;

const unreadableModels = async (): Promise<readonly string[]> => {
  const db = database() as unknown as Readonly<Record<string, Delegate>>;
  const models = Object.values(Prisma.ModelName);
  const failed = await Promise.all(
    models.map(async (model) => {
      const delegate = db[model.charAt(0).toLowerCase() + model.slice(1)];
      try {
        await delegate?.findFirst({});
        return delegate === undefined ? model : null;
      } catch {
        return model;
      }
    }),
  );
  return failed.filter((model) => model !== null);
};

const readThroughTheApp = async (): Promise<ReadResult> => {
  const { id: userId } = await ensureAppUser(serverEnv().LOCAL_USER_ID);
  const listed = await personalDataStore().list(userId);
  const observations = await readPersonalObservationPage(
    userId,
    new Date(0),
    new Date(8.64e15),
    50,
    null,
  );
  return {
    stored: await database().personalDataset.count(),
    listed: listed.length,
    empty: listed.filter((dataset) => dataset.rowCount === 0).length,
    observations: observations.length,
    unreadable: await unreadableModels(),
  };
};

const main = async (): Promise<number> => {
  const [beforePath, afterPath] = process.argv.slice(2);
  if (beforePath === undefined || afterPath === undefined) {
    console.error("use: db:release-upgrade <before.json> <after.json>");
    return 2;
  }
  const before = stateFrom(beforePath);
  const after = stateFrom(afterPath);
  const read = await readThroughTheApp();
  const problems = [...upgradeProblems(before, after), ...readProblems(read)];
  const kept = Object.values(before).reduce((total, table) => total + table.rows, 0);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`release-upgrade: ${problem}`);
    return 1;
  }
  console.log(
    `release-upgrade OK: ${String(kept)} row(s) kept, ${String(read.listed)} dataset(s) listed, ` +
      `${String(read.observations)} observation(s) read, every model readable`,
  );
  return 0;
};

let code = 1;
try {
  code = await main();
} catch (error) {
  console.error(`release-upgrade: ${error instanceof Error ? error.message : "failed"}`);
}
await database().$disconnect();
process.exit(code);
