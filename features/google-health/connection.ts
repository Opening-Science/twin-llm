import "server-only";

import { randomBytes } from "node:crypto";

import {
  GoogleHealthClient,
  getDataTypes,
  getGoogleHealthAuthUrl,
  initializeGoogleHealthClient,
  type AllType,
} from "@open-twin/provider-google-health";
import type { Bundle } from "fhir/r4";
import type { Auth } from "googleapis";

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
import { googleHealthEnv } from "@/infrastructure/env";
import {
  buildGoogleHealthFhirBundle,
  getGoogleHealthCredentials,
  setGoogleHealthCredentials,
} from "@/infrastructure/open-twin-adapters/google-health";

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

import { buildGoogleHealthSummary, type GoogleHealthSummary } from "./summary";
import { decryptGoogleHealthSecret, encryptGoogleHealthSecret } from "./token-crypto";

const TABLE = "google_health_connections";

/** The env-key ciphertext of both tokens, sealed for one row with the owner's keys (#341). */
const sealedTokens = (
  cipher: FieldCipher,
  rowId: string,
  tokens: Readonly<{ access_token: string; refresh_token: string }>,
  encrypt: (plaintext: string) => string = encryptGoogleHealthSecret,
) => ({
  accessTokenEnc: sealToken(
    cipher,
    TABLE,
    "accessTokenEnc",
    rowId,
    encrypt(tokens.access_token),
  ),
  refreshTokenEnc: sealToken(
    cipher,
    TABLE,
    "refreshTokenEnc",
    rowId,
    encrypt(tokens.refresh_token),
  ),
});

/** Core types for an evening demo — dense enough without flooding heart-rate samples. */
const SYNC_TYPES = [
  "steps",
  "sleep",
  "daily-resting-heart-rate",
  "daily-heart-rate-variability",
  "daily-oxygen-saturation",
  "active-minutes",
  "activity-level",
  "distance",
  "weight",
] as const satisfies readonly AllType[];

export const createGoogleHealthOAuthState = (): string => randomBytes(16).toString("hex");

export const googleHealthAppConfig = () => {
  const env = googleHealthEnv();
  if (!env) return null;
  return {
    clientId: env.clientId,
    clientSecret: env.clientSecret,
    redirectUri: env.redirectUri,
  };
};

export const buildGoogleHealthAuthorizeUrl = (): string => {
  const config = googleHealthAppConfig();
  if (!config) throw new Error("Google Health is not configured.");
  const client = new GoogleHealthClient(config);
  return getGoogleHealthAuthUrl(client);
};

const toExpiry = (tokens: Auth.Credentials): Date => {
  if (typeof tokens.expiry_date === "number") {
    return new Date(tokens.expiry_date);
  }
  // Google usually returns ~1h; persist a conservative estimate when missing.
  return new Date(Date.now() + 3_500_000);
};

/** The OAuth link's write; a sync stores tokens through `storeSyncedGoogleHealthTokens`. */
export const persistGoogleHealthTokens = async (params: {
  readonly userId: string;
  readonly tokens: Auth.Credentials;
  readonly subjectKey?: string;
}) => {
  if (!params.tokens.access_token || !params.tokens.refresh_token) {
    throw new Error(
      "Google Health did not return both access and refresh tokens. Re-consent with prompt=consent.",
    );
  }

  // Sealed with the owner's keys (#341); nothing is stored while locked.
  const cipher = await cipherForUser(params.userId);
  const existing = await database().googleHealthConnection.findUnique({
    where: { userId: params.userId },
    select: { id: true },
  });
  const id = existing?.id ?? newRowId();
  const data = {
    ...sealedTokens(cipher, id, {
      access_token: params.tokens.access_token,
      refresh_token: params.tokens.refresh_token,
    }),
    accessTokenExpiresAt: toExpiry(params.tokens),
    ...(params.subjectKey ? { subjectKey: params.subjectKey } : {}),
  };

  await database().googleHealthConnection.upsert({
    where: { userId: params.userId },
    create: { id, userId: params.userId, ...data },
    update: data,
  });
};

export const exchangeAndPersistGoogleHealthCode = async (params: {
  readonly userId: string;
  readonly code: string;
}) => {
  const config = googleHealthAppConfig();
  if (!config) throw new Error("Google Health is not configured.");

  const client = new GoogleHealthClient(config);
  const tokens = await initializeGoogleHealthClient(client, params.code);
  await persistGoogleHealthTokens({
    userId: params.userId,
    tokens,
    subjectKey: params.userId,
  });
};

/** The client for the stored link, and the link itself, or null when not linked. */
const loadClientForUser = async (
  userId: string,
): Promise<Readonly<{
  client: GoogleHealthClient;
  link: SyncLink;
  subjectKey: string | null;
}> | null> => {
  const config = googleHealthAppConfig();
  if (!config) return null;

  const connection = await database().googleHealthConnection.findUnique({
    where: { userId },
  });
  if (!connection) return null;

  // Tokens open only with the owner's unlocked vault (#341); locked, this throws.
  const cipher = await cipherForUser(userId);
  const open = (column: "accessTokenEnc" | "refreshTokenEnc") =>
    decryptGoogleHealthSecret(
      openToken(cipher, TABLE, column, connection.id, connection[column]),
    );
  const client = new GoogleHealthClient(config);
  setGoogleHealthCredentials(client, {
    access_token: open("accessTokenEnc"),
    refresh_token: open("refreshTokenEnc"),
    expiry_date: connection.accessTokenExpiresAt.getTime(),
    token_type: "Bearer",
  });

  return {
    client,
    link: { id: connection.id, userId },
    subjectKey: connection.subjectKey,
  };
};

/**
 * Stores credentials refreshed during a sync on the link the sync started
 * from. Never an upsert, and never the row a later link wrote: after Unlink
 * this matches no row and returns false.
 */
export const storeSyncedGoogleHealthTokens = async (
  link: SyncLink,
  tokens: Auth.Credentials,
  ports?: SyncWritePorts,
): Promise<boolean> => {
  if (!tokens.access_token || !tokens.refresh_token) return false;

  const cipher = await (ports?.cipher ?? cipherForUser)(link.userId);
  const { count } = await (
    ports?.database ?? database
  )().googleHealthConnection.updateMany({
    where: linkRow(link),
    data: {
      ...sealedTokens(
        cipher,
        link.id,
        { access_token: tokens.access_token, refresh_token: tokens.refresh_token },
        ports?.encrypt,
      ),
      accessTokenExpiresAt: toExpiry(tokens),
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
export const saveGoogleHealthSnapshot = async (
  link: SyncLink,
  snapshot: Readonly<{
    startDate: string;
    endDate: string;
    summary: GoogleHealthSummary;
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
    summary: sealJson(cipher, "google_health_snapshots", "summary", id, snapshot.summary),
    fhirBundle: sealNullableJson(
      cipher,
      "google_health_snapshots",
      "fhirBundle",
      id,
      snapshot.fhirBundle ?? null,
    ),
  };
  return (ports?.database ?? database)().$transaction(async (tx) => {
    const { count } = await tx.googleHealthConnection.updateMany({
      where: linkRow(link),
      data: { lastSyncAt: new Date() },
    });
    if (count === 0) return false;
    await tx.googleHealthSnapshot.create({ data });
    return true;
  });
};

/**
 * Fetches one Google Health sync and returns the summary with the step that
 * stores it. Refreshed credentials are stored at once; the snapshot and
 * `lastSyncAt` only when `save` runs, which `auditThenSave` does after the
 * audit row.
 */
export const syncGoogleHealthForUser = async (
  userId: string,
  options?: { readonly startDate?: string; readonly endDate?: string },
): Promise<PreparedSync<GoogleHealthSummary>> => {
  const loaded = await loadClientForUser(userId);
  if (!loaded) throw new Error("Connect Google Health before syncing.");
  const { client, link } = loaded;

  const { startDate, endDate } = resolveSyncDateWindow(options);
  // Google Health wants ISO timestamps; civil-date types use the wearer's zone.
  const startIso = `${startDate}T00:00:00Z`;
  const endIso = `${endDate}T23:59:59Z`;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const { responses, issues } = await getDataTypes({
    client,
    types: [...SYNC_TYPES],
    start_date: startIso,
    end_date: endIso,
    timeZone,
  });
  // Under the person's shared subject, as Oura and WHOOP are (#476).
  const bundle = buildGoogleHealthFhirBundle(responses, {
    subjectKey: loaded.subjectKey ?? userId,
    timestamp: new Date().toISOString(),
  });

  if (issues?.issue?.length) {
    console.warn(
      "[google-health] partial sync issues",
      issues.issue.map((i) => i.diagnostics ?? i.code).join("; "),
    );
  }

  await storeSyncedGoogleHealthTokens(link, getGoogleHealthCredentials(client));

  const summary = buildGoogleHealthSummary(bundle, { startDate, endDate });

  const save = async () => {
    await saveGoogleHealthSnapshot(link, {
      startDate,
      endDate,
      summary,
      fhirBundle: bundle,
    });
  };

  return { synced: summary, save };
};

/**
 * Snapshots are read only while the account is linked, so rows an older
 * Unlink left behind never reach a prompt or a page.
 */
const linkedSnapshots = (userId: string) => ({
  userId,
  user: { googleHealthConnection: { isNot: null } },
});

export const getLatestGoogleHealthSummary = async (
  userId: string,
  ports?: { readonly cipher?: (userId: string) => Promise<FieldCipher> },
): Promise<GoogleHealthSummary | null> => {
  const snap = await database().googleHealthSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, summary: true },
  });

  if (!snap) return null;
  return openJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "google_health_snapshots",
    "summary",
    snap.id,
    snap.summary,
  ) as GoogleHealthSummary;
};

/**
 * The FHIR bundle of the latest snapshot, opened, for the detail route only:
 * it never leaves the server, and the route sends a few aggregates of it.
 */
export const getLatestGoogleHealthBundle = async (
  userId: string,
  ports?: { readonly cipher?: (userId: string) => Promise<FieldCipher> },
): Promise<unknown> => {
  const snap = await database().googleHealthSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, fhirBundle: true },
  });

  if (!snap) return null;
  return openNullableJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "google_health_snapshots",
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
 * `getLatestGoogleHealthBundle`, and never leaves the server.
 */
export const getGoogleHealthHistoryBundle = async (
  userId: string,
  window: HistoryWindow,
  ports?: {
    readonly database?: typeof database;
    readonly cipher?: (userId: string) => Promise<FieldCipher>;
    readonly today?: () => string;
  },
): Promise<Bundle | null> => {
  const rows = await (ports?.database ?? database)().googleHealthSnapshot.findMany({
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
    "google_health_snapshots",
    rows,
  );
};

export const getGoogleHealthConnectionStatus = async (userId: string) => {
  const connection = await database().googleHealthConnection.findUnique({
    where: { userId },
    select: { linkedAt: true, lastSyncAt: true },
  });

  return {
    configured: googleHealthEnv() !== null,
    connected: connection !== null,
    linkedAt: connection?.linkedAt?.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
  };
};

/**
 * Unlink removes the account and everything synced from it in one transaction.
 * A snapshot left behind would still feed every personal chat turn. The
 * connection goes first: a sync saving at the same moment holds its row
 * (`saveGoogleHealthSnapshot`), so this waits for it and the snapshot delete
 * then sees the snapshot it stored.
 */
export const disconnectGoogleHealth = async (
  userId: string,
  ports?: { readonly database?: typeof database },
): Promise<void> => {
  const db = (ports?.database ?? database)();
  await db.$transaction([
    db.googleHealthConnection.deleteMany({ where: { userId } }),
    db.googleHealthSnapshot.deleteMany({ where: { userId } }),
  ]);
};
