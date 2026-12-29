import "server-only";

import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { database } from "@/infrastructure/database";
import { storageEnv } from "@/infrastructure/env";
import { ownerRowCountsSql } from "@/infrastructure/personal-columns";
import { checkedTables, type SqlRun } from "@/infrastructure/reseal";
import { type PathFacts, shownPath } from "@/infrastructure/storage-hardening";
import { statFacts } from "@/infrastructure/storage-ports";
import { vaultFilePath } from "@/infrastructure/vault-file";
import { ANCHOR_DIR_NAME } from "@/packages/audit/anchor-store";

import {
  type CopyFiles,
  countScanFiles,
  type Presence,
  type TableRows,
} from "./copies-view";

/**
 * The counts behind "Where your data lives" on Customize · Privacy: the
 * person's rows per personal table, and what this app's own folders hold.
 * Table names, file names and counts only. No row and no file is opened, so
 * this works whether or not the vault is unlocked.
 */

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

const errorCode = (error: unknown): string | null => {
  const code =
    typeof error === "object" && error !== null ? Reflect.get(error, "code") : null;
  return typeof code === "string" ? code : null;
};

const query: SqlRun = async (sql, params) => {
  const rows: unknown = await database().$queryRawUnsafe(sql, ...params);
  return Array.isArray(rows) ? rows : [];
};

/** One person's rows in every personal table that exists; null when the count failed. */
export const tableRowsOf = async (
  userId: string,
): Promise<readonly TableRows[] | null> => {
  try {
    const present = await checkedTables(query);
    if (present.length === 0) return [];
    const rows = await query(ownerRowCountsSql(present), [userId]);
    return rows.map((row) => ({ table: String(row.table), rows: Number(row.n) }));
  } catch (error) {
    console.error("[privacy] personal tables could not be counted", errorName(error));
    return null;
  }
};

/** The names in a folder; none when it is missing, null when it cannot be listed. */
const namesIn = async (dir: string): Promise<readonly string[] | null> => {
  try {
    return await readdir(dir);
  } catch (error) {
    return errorCode(error) === "ENOENT" ? [] : null;
  }
};

const presenceOf = (facts: PathFacts): Presence =>
  facts.kind === "found" ? "present" : facts.kind === "missing" ? "missing" : "unknown";

/** The same shape `packages/vitronic/glb.ts` accepts for a person's scan folder. */
const SAFE_USER_ID = /^[A-Za-z0-9_-]+$/;

/**
 * What this app's own folders hold for one person. `userId` names the scan
 * folder, `actor` the key file; either may be null when nobody is signed in.
 */
export const copyFilesOf = async (
  who: Readonly<{ userId: string | null; actor: string | null }>,
): Promise<CopyFiles> => {
  const env = storageEnv();
  const cwd = process.cwd();
  const where = { cwd, home: homedir() };
  const scanNames =
    who.userId !== null && SAFE_USER_ID.test(who.userId)
      ? namesIn(join(/* turbopackIgnore: true */ env.vitronicDir, who.userId))
      : Promise.resolve<readonly string[] | null>([]);
  const [scans, backups, keyFile, anchors, settingsFile] = await Promise.all([
    scanNames,
    namesIn(join(/* turbopackIgnore: true */ env.stateDir, "backups")),
    who.actor === null
      ? Promise.resolve<PathFacts>({ kind: "missing" })
      : statFacts(vaultFilePath(env.stateDir, who.actor)),
    statFacts(join(/* turbopackIgnore: true */ env.stateDir, ANCHOR_DIR_NAME)),
    statFacts(join(/* turbopackIgnore: true */ cwd, ".env.local")),
  ]);
  const scanCounts = scans === null ? null : countScanFiles(scans);
  return {
    stateDir: shownPath(env.stateDir, where),
    scanDir: shownPath(env.vitronicDir, where),
    scansSealed: scanCounts?.sealed ?? null,
    scansPlain: scanCounts?.plain ?? null,
    keyFile: presenceOf(keyFile),
    anchors: presenceOf(anchors),
    backups: backups?.length ?? null,
    settingsFile: presenceOf(settingsFile),
  };
};
