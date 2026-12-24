import "server-only";

import { getOuraData, type SupportedScope } from "@open-twin/provider-oura";
import type { Bundle } from "fhir/r4";

import { openToken, sealToken } from "@/infrastructure/connector-tokens";
import { database } from "@/infrastructure/database";
import {
  type FieldCipher,
  newRowId,
  openJson,
  openNullableJson,
  sealJson,
  sealNullableJson,
} from "@/infrastructure/field-cipher";
import { cipherForUser } from "@/infrastructure/field-cipher-runtime";
import { ouraEnv } from "@/infrastructure/env";
import {
  buildOuraFhirBundle,
  HostOuraTokenHandler,
} from "@/infrastructure/open-twin-adapters/oura";

import type { PreparedSync } from "@/features/wearables/audited-sync";
import {
  linkRow,
  type SyncLink,
  type SyncWritePorts,
} from "@/features/wearables/sync-link";
import { resolveSyncDateWindow } from "@/features/wearables/sync-window";
import {
  HISTORY_SELECT,
  HISTORY_SNAPSHOT_LIMIT,
  historyWindowWhere,
  openHistoryRows,
  todayUtc,
  type HistoryWindow,
} from "@/features/wearables/snapshot-history";

import { buildOuraSummary, type OuraSummary } from "./summary";
import { decryptSecret, encryptSecret } from "./token-crypto";

/** Oura v2 collections one sync fetches, in request order. */
export const OURA_SYNC_TYPES = [
  "personal_info",
  "sleep",
  "daily_readiness",
  "daily_activity",
  "workout",
  "daily_spo2",
  "daily_stress",
  "vO2_max",
] as const satisfies readonly SupportedScope[];

/**
 * Oura OAuth scopes (cloud.ouraring.com/docs/authentication).
 * Distinct from OURA_SYNC_TYPES — those are v2 API collection names used only
 * when fetching data. Sending collection names as `scope=` yields
 * invalid_request. `workout` covers workouts and `spo2` the nightly SpO2
 * average; Oura names no scope of their own for daily_stress and vO2_max.
 */
export const OURA_OAUTH_SCOPES = [
  "email",
  "personal",
  "daily",
  "workout",
  "spo2",
] as const;

const TABLE = "oura_connections";

export const ouraAppConfig = () => {
  const env = ouraEnv();
  if (!env) return null;

  return {
    clientId: env.clientId,
    clientSecret: env.clientSecret,
    redirectUri: env.redirectUri,
    // OpenTwin types `scopes` as API collections; OAuth needs email/personal/daily.
    scopes: [...OURA_OAUTH_SCOPES] as never as SupportedScope[],
  };
};

export const createTokenHandlerFromCode = async (authorizationCode: string) => {
  const config = ouraAppConfig();
  if (!config) throw new Error("Oura is not configured.");

  const handler = new HostOuraTokenHandler(config, authorizationCode);
  await handler.authenticate();
  return handler;
};

export const loadTokenHandlerForUser = async (userId: string) => {
  const config = ouraAppConfig();
  if (!config) return null;

  const connection = await database().ouraConnection.findUnique({ where: { userId } });
  if (!connection) return null;

  // Tokens open only with the owner's unlocked vault (#341); locked, this throws.
  const cipher = await cipherForUser(userId);
  const open = (column: "accessTokenEnc" | "refreshTokenEnc") =>
    decryptSecret(openToken(cipher, TABLE, column, connection.id, connection[column]));
  const handler = new HostOuraTokenHandler(config, "");
  handler.setTokens({
    access_token: open("accessTokenEnc"),
    refresh_token: open("refreshTokenEnc"),
    token_type: "bearer",
    expires_in: Math.max(
      60,
      Math.floor((connection.accessTokenExpiresAt.getTime() - Date.now()) / 1000),
    ),
  });

  return { handler, connection };
};

/** The OAuth link's write; a sync stores tokens through `storeSyncedOuraTokens`. */
export const persistOuraTokens = async (params: {
  readonly userId: string;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
  readonly subjectKey?: string | null;
}) => {
  const expiresAt = new Date(Date.now() + params.expiresIn * 1000);
  // Sealed with the owner's keys (#341); nothing is stored while locked.
  const cipher = await cipherForUser(params.userId);
  const existing = await database().ouraConnection.findUnique({
    where: { userId: params.userId },
    select: { id: true },
  });
  const id = existing?.id ?? newRowId();
  const data = {
    accessTokenEnc: sealToken(
      cipher,
      TABLE,
      "accessTokenEnc",
      id,
      encryptSecret(params.accessToken),
    ),
    refreshTokenEnc: sealToken(
      cipher,
      TABLE,
      "refreshTokenEnc",
      id,
      encryptSecret(params.refreshToken),
    ),
    accessTokenExpiresAt: expiresAt,
    subjectKey: params.subjectKey ?? undefined,
  };

  await database().ouraConnection.upsert({
    where: { userId: params.userId },
    create: { id, userId: params.userId, ...data },
    update: data,
  });
};

/**
 * Stores tokens refreshed during a sync on the link the sync started from.
 * Never an upsert: after Unlink this matches no row and returns false, so a
 * running sync cannot bring the connection back.
 */
export const storeSyncedOuraTokens = async (
  link: SyncLink,
  tokens: Readonly<{ accessToken: string; refreshToken: string; expiresIn: number }>,
  ports?: SyncWritePorts,
): Promise<boolean> => {
  const cipher = await (ports?.cipher ?? cipherForUser)(link.userId);
  const encrypt = ports?.encrypt ?? encryptSecret;
  const { count } = await (ports?.database ?? database)().ouraConnection.updateMany({
    where: linkRow(link),
    data: {
      accessTokenEnc: sealToken(
        cipher,
        TABLE,
        "accessTokenEnc",
        link.id,
        encrypt(tokens.accessToken),
      ),
      refreshTokenEnc: sealToken(
        cipher,
        TABLE,
        "refreshTokenEnc",
        link.id,
        encrypt(tokens.refreshToken),
      ),
      accessTokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
    },
  });
  return count > 0;
};

/**
 * Stores one synced snapshot, only while the link the sync started from is
 * still there. `lastSyncAt` is written first, inside the same transaction:
 * it locks the connection row, so an Unlink running at the same moment waits
 * and then deletes this snapshot too, or has already deleted the row and
 * nothing is stored. Returns false when the link is gone.
 */
export const saveOuraSnapshot = async (
  link: SyncLink,
  snapshot: Readonly<{
    startDate: string;
    endDate: string;
    summary: OuraSummary;
    fhirBundle: unknown;
  }>,
  ports?: SyncWritePorts,
): Promise<boolean> => {
  // Sealed with the person's keys (#141); refused while their vault is locked.
  const cipher = await (ports?.cipher ?? cipherForUser)(link.userId);
  const id = crypto.randomUUID();
  const data = {
    id,
    userId: link.userId,
    startDate: snapshot.startDate,
    endDate: snapshot.endDate,
    summary: sealJson(cipher, "oura_snapshots", "summary", id, snapshot.summary),
    fhirBundle: sealNullableJson(
      cipher,
      "oura_snapshots",
      "fhirBundle",
      id,
      snapshot.fhirBundle ?? null,
    ),
  };
  return (ports?.database ?? database)().$transaction(async (tx) => {
    const { count } = await tx.ouraConnection.updateMany({
      where: linkRow(link),
      data: { lastSyncAt: new Date() },
    });
    if (count === 0) return false;
    await tx.ouraSnapshot.create({ data });
    return true;
  });
};

/**
 * Fetches one Oura sync and returns the summary with the step that stores it.
 * Refreshed tokens are stored at once; the snapshot and `lastSyncAt` only
 * when `save` runs, which `auditThenSave` does after the audit row.
 */
export const syncOuraForUser = async (
  userId: string,
  options: {
    readonly sandbox?: boolean;
    readonly startDate?: string;
    readonly endDate?: string;
  } = {},
): Promise<PreparedSync<OuraSummary>> => {
  const loaded = await loadTokenHandlerForUser(userId);
  if (!loaded) throw new Error("Connect Oura before syncing.");

  const { startDate, endDate } = resolveSyncDateWindow(options);

  const request = {
    types: [...OURA_SYNC_TYPES],
    start_date: startDate,
    end_date: endDate,
  };

  const dataResult = options.sandbox
    ? await getOuraData(request, loaded.handler, { sandbox: true })
    : await getOuraData(request, loaded.handler);

  // The bundle is built from the same responses as the summary, so one sync
  // calls each endpoint once.
  let fhirBundle: unknown = null;
  try {
    fhirBundle = buildOuraFhirBundle(dataResult.data, request, {
      subjectKey: loaded.connection.subjectKey ?? userId,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Summary still works without a FHIR bundle (e.g. missing personal_info subject).
    console.warn(
      "[oura] FHIR bundle build skipped",
      error instanceof Error ? error.name : "unknown",
    );
  }

  const summary = buildOuraSummary(dataResult.data, { startDate, endDate });

  const link: SyncLink = { id: loaded.connection.id, userId };
  const tokens = loaded.handler.lastTokens();
  if (tokens) {
    await storeSyncedOuraTokens(link, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
    });
  }

  const save = async () => {
    await saveOuraSnapshot(link, { startDate, endDate, summary, fhirBundle });
  };

  return { synced: summary, save };
};

/**
 * Snapshots are read only while the account is linked, so rows an older
 * Unlink left behind never reach a prompt or a page.
 */
const linkedSnapshots = (userId: string) => ({
  userId,
  user: { ouraConnection: { isNot: null } },
});

export const getLatestOuraSummary = async (
  userId: string,
  ports?: {
    readonly database?: typeof database;
    readonly cipher?: (userId: string) => Promise<FieldCipher>;
  },
): Promise<OuraSummary | null> => {
  const db = ports?.database ?? database;
  const snap = await db().ouraSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, summary: true },
  });

  if (!snap) return null;
  return openJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "oura_snapshots",
    "summary",
    snap.id,
    snap.summary,
  ) as OuraSummary;
};

/**
 * The FHIR bundle of the latest snapshot, opened, for the detail route only:
 * it never leaves the server, and the route sends a few aggregates of it.
 */
export const getLatestOuraBundle = async (
  userId: string,
  ports?: { readonly cipher?: (userId: string) => Promise<FieldCipher> },
): Promise<unknown> => {
  const snap = await database().ouraSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, fhirBundle: true },
  });

  if (!snap) return null;
  return openNullableJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "oura_snapshots",
    "fhirBundle",
    snap.id,
    snap.fhirBundle,
  );
};

/**
 * Every stored snapshot that can hold a day of `window`, merged into one
 * bundle (#1053): the newest snapshot wins a metric on a day, so older
 * syncs fill only the days and metrics newer ones lack. For Your Day,
 * Replay and Twin Recap; the dashboard, detail route and chat keep the
 * latest snapshot. Opened with the owner's keys like
 * `getLatestOuraBundle`, and never leaves the server.
 */
export const getOuraHistoryBundle = async (
  userId: string,
  window: HistoryWindow,
  ports?: {
    readonly database?: typeof database;
    readonly cipher?: (userId: string) => Promise<FieldCipher>;
    readonly today?: () => string;
  },
): Promise<Bundle | null> => {
  const rows = await (ports?.database ?? database)().ouraSnapshot.findMany({
    where: {
      ...linkedSnapshots(userId),
      ...historyWindowWhere(window, (ports?.today ?? todayUtc)()),
    },
    orderBy: [{ syncedAt: "desc" }, { id: "desc" }],
    take: HISTORY_SNAPSHOT_LIMIT,
    select: HISTORY_SELECT,
  });
  if (rows.length === 0) return null;
  return openHistoryRows(
    await (ports?.cipher ?? cipherForUser)(userId),
    "oura_snapshots",
    rows,
  );
};

export const getOuraConnectionStatus = async (userId: string) => {
  const connection = await database().ouraConnection.findUnique({
    where: { userId },
    select: { linkedAt: true, lastSyncAt: true },
  });

  return {
    configured: ouraEnv() !== null,
    connected: connection !== null,
    linkedAt: connection?.linkedAt?.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
  };
};

/**
 * Unlink removes the account and everything synced from it in one transaction.
 * A snapshot left behind would still feed every personal chat turn. The
 * connection goes first: a sync saving at the same moment holds its row
 * (`saveOuraSnapshot`), so this waits for it and the snapshot delete then
 * sees the snapshot it stored.
 */
export const disconnectOura = async (
  userId: string,
  ports?: { readonly database?: typeof database },
): Promise<void> => {
  const db = (ports?.database ?? database)();
  await db.$transaction([
    db.ouraConnection.deleteMany({ where: { userId } }),
    db.ouraSnapshot.deleteMany({ where: { userId } }),
  ]);
};
