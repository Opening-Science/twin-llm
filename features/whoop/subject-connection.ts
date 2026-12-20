import "server-only";

import { exchangeWhoopCode, refreshWhoopToken } from "@open-twin/provider-whoop";
import type { Bundle } from "fhir/r4";

import { openToken } from "@/infrastructure/connector-tokens";
import { database } from "@/infrastructure/database";
import {
  newRowId,
  openJson,
  sealJson,
  sealNullableJson,
} from "@/infrastructure/field-cipher";
import { cipherForUser } from "@/infrastructure/field-cipher-runtime";
import { whoopEnv } from "@/infrastructure/env";

import type { PreparedSync } from "@/features/wearables/audited-sync";
import {
  HISTORY_SELECT,
  HISTORY_SNAPSHOT_LIMIT,
  historyWindowWhere,
  type HistoryWindow,
  openHistoryRows,
  todayUtc,
} from "@/features/wearables/snapshot-history";

import { fetchWhoopSync, sealWhoopTokens, whoopAppConfig } from "./connection";
import type { WhoopSummary } from "./summary";
import { decryptWhoopSecret } from "./token-crypto";

/**
 * Whoop for a scan subject who is not Self, such as a partner who consented
 * to be scanned on the owner's machine. Everything lives in its own tables,
 * so this person's readings never reach the owner's chat context (which reads
 * `whoop_snapshots` only). Rows are sealed with the owner's keys, as the
 * subject's scan is, and go when the subject is deleted.
 */

type WhoopTokenResponse = Awaited<ReturnType<typeof exchangeWhoopCode>>;

const TABLE = "subject_whoop_connections";
const SNAPSHOTS = "subject_whoop_snapshots";

type SubjectLink = Readonly<{ id: string; userId: string; subjectId: string }>;

const linkRow = (link: SubjectLink) => ({
  id: link.id,
  userId: link.userId,
  subjectId: link.subjectId,
});

/**
 * The subject, only when it belongs to this owner and is not Self: Self's
 * Whoop is the owner's own and goes through `connection.ts`.
 */
export const requireOtherSubject = async (userId: string, subjectId: string) => {
  const subject = await database().vitronicSubject.findFirst({
    where: { id: subjectId, userId, isSelf: false },
    select: { id: true },
  });
  if (!subject) throw new Error("whoop-subject-not-found");
  return subject;
};

export const exchangeAndPersistSubjectWhoopCode = async (params: {
  readonly userId: string;
  readonly subjectId: string;
  readonly code: string;
}) => {
  const config = whoopAppConfig();
  if (!config) throw new Error("Whoop is not configured.");
  await requireOtherSubject(params.userId, params.subjectId);
  const tokens = await exchangeWhoopCode(params.code, config);
  const cipher = await cipherForUser(params.userId);
  const existing = await database().subjectWhoopConnection.findUnique({
    where: { subjectId: params.subjectId },
    select: { id: true },
  });
  const id = existing?.id ?? newRowId();
  const data = sealWhoopTokens(cipher, TABLE, id, tokens);
  await database().subjectWhoopConnection.upsert({
    where: { subjectId: params.subjectId },
    create: { id, userId: params.userId, subjectId: params.subjectId, ...data },
    update: data,
  });
};

/** Never an upsert: after Unlink this matches no row, so a sync cannot relink. */
const storeRefreshedTokens = async (
  link: SubjectLink,
  tokens: WhoopTokenResponse,
): Promise<boolean> => {
  const cipher = await cipherForUser(link.userId);
  const { count } = await database().subjectWhoopConnection.updateMany({
    where: linkRow(link),
    data: sealWhoopTokens(cipher, TABLE, link.id, tokens),
  });
  return count > 0;
};

const loadAccessToken = async (
  userId: string,
  subjectId: string,
): Promise<Readonly<{ accessToken: string; link: SubjectLink }> | null> => {
  const config = whoopAppConfig();
  if (!config) return null;
  const connection = await database().subjectWhoopConnection.findFirst({
    where: { userId, subjectId },
  });
  if (!connection) return null;
  const link: SubjectLink = { id: connection.id, userId, subjectId };

  const cipher = await cipherForUser(userId);
  const open = (column: "accessTokenEnc" | "refreshTokenEnc") =>
    decryptWhoopSecret(
      openToken(cipher, TABLE, column, connection.id, connection[column]),
    );
  if (connection.accessTokenExpiresAt.getTime() - Date.now() > 60_000) {
    return { accessToken: open("accessTokenEnc"), link };
  }
  const tokens = await refreshWhoopToken(open("refreshTokenEnc"), config);
  if (!(await storeRefreshedTokens(link, tokens))) return null;
  return { accessToken: tokens.access_token, link };
};

/**
 * Stores one snapshot only while the link is still there; `lastSyncAt` goes
 * first in the same transaction so an Unlink waits for it (as `saveWhoopSnapshot`).
 */
const saveSnapshot = async (
  link: SubjectLink,
  snapshot: Readonly<{
    startDate: string;
    endDate: string;
    summary: WhoopSummary;
    fhirBundle: Bundle | undefined;
  }>,
): Promise<boolean> => {
  const cipher = await cipherForUser(link.userId);
  const id = crypto.randomUUID();
  const data = {
    id,
    userId: link.userId,
    subjectId: link.subjectId,
    startDate: snapshot.startDate,
    endDate: snapshot.endDate,
    summary: sealJson(cipher, SNAPSHOTS, "summary", id, snapshot.summary),
    fhirBundle: sealNullableJson(
      cipher,
      SNAPSHOTS,
      "fhirBundle",
      id,
      snapshot.fhirBundle ?? null,
    ),
  };
  return database().$transaction(async (tx) => {
    const { count } = await tx.subjectWhoopConnection.updateMany({
      where: linkRow(link),
      data: { lastSyncAt: new Date() },
    });
    if (count === 0) return false;
    await tx.subjectWhoopSnapshot.create({ data });
    return true;
  });
};

export const syncWhoopForSubject = async (
  userId: string,
  subjectId: string,
  options?: { readonly startDate?: string; readonly endDate?: string },
): Promise<PreparedSync<WhoopSummary>> => {
  const loaded = await loadAccessToken(userId, subjectId);
  if (!loaded) throw new Error("Connect Whoop before syncing.");
  const fetched = await fetchWhoopSync(loaded.accessToken, subjectId, options);
  const save = async () => {
    await saveSnapshot(loaded.link, fetched);
  };
  return { synced: fetched.summary, save };
};

/** The latest summary, read only while the subject's Whoop is linked. */
export const getLatestSubjectWhoopSummary = async (
  userId: string,
  subjectId: string,
): Promise<WhoopSummary | null> => {
  const snap = await database().subjectWhoopSnapshot.findFirst({
    where: { userId, subjectId, subject: { whoopConnection: { isNot: null } } },
    orderBy: { syncedAt: "desc" },
    select: { id: true, summary: true },
  });
  if (!snap) return null;
  return openJson(
    await cipherForUser(userId),
    SNAPSHOTS,
    "summary",
    snap.id,
    snap.summary,
  ) as WhoopSummary;
};

export const getSubjectWhoopStatus = async (userId: string, subjectId: string) => {
  const connection = await database().subjectWhoopConnection.findFirst({
    where: { userId, subjectId },
    select: { linkedAt: true, lastSyncAt: true },
  });
  return {
    configured: whoopEnv() !== null,
    connected: connection !== null,
    linkedAt: connection?.linkedAt.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
  };
};

/** Unlink removes the link and everything synced from it, connection first. */
export const disconnectSubjectWhoop = async (userId: string, subjectId: string) => {
  const db = database();
  await db.$transaction([
    db.subjectWhoopConnection.deleteMany({ where: { userId, subjectId } }),
    db.subjectWhoopSnapshot.deleteMany({ where: { userId, subjectId } }),
  ]);
};

/**
 * Every stored sync of the subject's Whoop that can hold a day of `window`,
 * merged like `getWhoopHistoryBundle` (#1053), read only while it is linked.
 * For Twin Recap; never leaves the server.
 */
export const getSubjectWhoopHistoryBundle = async (
  userId: string,
  subjectId: string,
  window: HistoryWindow,
): Promise<Bundle | null> => {
  const rows = await database().subjectWhoopSnapshot.findMany({
    where: {
      userId,
      subjectId,
      subject: { whoopConnection: { isNot: null } },
      ...historyWindowWhere(window, todayUtc()),
    },
    orderBy: [{ syncedAt: "desc" }, { id: "desc" }],
    take: HISTORY_SNAPSHOT_LIMIT,
    select: HISTORY_SELECT,
  });
  if (rows.length === 0) return null;
  return openHistoryRows(await cipherForUser(userId), SNAPSHOTS, rows);
};
