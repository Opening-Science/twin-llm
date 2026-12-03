import "server-only";

import {
  exchangeWhoopCode,
  getWhoopAuthorizationUrl,
  refreshWhoopToken,
  type WhoopAppConfig,
} from "@open-twin/provider-whoop";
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
import { whoopEnv } from "@/infrastructure/env";
import {
  buildWhoopFhirBundle,
  fetchWhoopWindow,
} from "@/infrastructure/open-twin-adapters/whoop";

import type { PreparedSync } from "@/features/wearables/audited-sync";
import {
  linkRow,
  type SyncLink,
  type SyncWritePorts,
} from "@/features/wearables/sync-link";
import {
  resolveSyncDateWindow,
  syncWindowToUtcTimestamps,
} from "@/features/wearables/sync-window";

import { buildWhoopSummary, type WhoopSummary } from "./summary";
import { decryptWhoopSecret, encryptWhoopSecret } from "./token-crypto";

type WhoopTokenResponse = Awaited<ReturnType<typeof exchangeWhoopCode>>;

const TABLE = "whoop_connections";

export const whoopAppConfig = (): WhoopAppConfig | null => {
  const env = whoopEnv();
  if (!env) return null;
  return {
    clientId: env.clientId,
    clientSecret: env.clientSecret,
    redirectUri: env.redirectUri,
  };
};

export const buildWhoopAuthorizeUrl = (state: string): string => {
  const config = whoopAppConfig();
  if (!config) throw new Error("Whoop is not configured.");
  return getWhoopAuthorizationUrl(config, state);
};

/** The OAuth link's write; a sync stores tokens through `storeSyncedWhoopTokens`. */
export const persistWhoopTokens = async (params: {
  readonly userId: string;
  readonly tokens: WhoopTokenResponse;
}) => {
  const expiresAt = new Date(Date.now() + params.tokens.expires_in * 1000);
  // Sealed with the owner's keys (#341); nothing is stored while locked.
  const cipher = await cipherForUser(params.userId);
  const existing = await database().whoopConnection.findUnique({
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
      encryptWhoopSecret(params.tokens.access_token),
    ),
    refreshTokenEnc: sealToken(
      cipher,
      TABLE,
      "refreshTokenEnc",
      id,
      encryptWhoopSecret(params.tokens.refresh_token),
    ),
    accessTokenExpiresAt: expiresAt,
  };

  await database().whoopConnection.upsert({
    where: { userId: params.userId },
    create: { id, userId: params.userId, ...data },
    update: data,
  });
};

export const exchangeAndPersistWhoopCode = async (params: {
  readonly userId: string;
  readonly code: string;
}) => {
  const config = whoopAppConfig();
  if (!config) throw new Error("Whoop is not configured.");
  const tokens = await exchangeWhoopCode(params.code, config);
  await persistWhoopTokens({ userId: params.userId, tokens });
};

/**
 * Stores tokens refreshed during a sync on the link the sync started from.
 * Never an upsert: after Unlink this matches no row and returns false, so a
 * running sync cannot bring the connection back.
 */
export const storeSyncedWhoopTokens = async (
  link: SyncLink,
  tokens: WhoopTokenResponse,
  ports?: SyncWritePorts,
): Promise<boolean> => {
  const cipher = await (ports?.cipher ?? cipherForUser)(link.userId);
  const encrypt = ports?.encrypt ?? encryptWhoopSecret;
  const { count } = await (ports?.database ?? database)().whoopConnection.updateMany({
    where: linkRow(link),
    data: {
      accessTokenEnc: sealToken(
        cipher,
        TABLE,
        "accessTokenEnc",
        link.id,
        encrypt(tokens.access_token),
      ),
      refreshTokenEnc: sealToken(
        cipher,
        TABLE,
        "refreshTokenEnc",
        link.id,
        encrypt(tokens.refresh_token),
      ),
      accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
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
export const saveWhoopSnapshot = async (
  link: SyncLink,
  snapshot: Readonly<{
    startDate: string;
    endDate: string;
    summary: WhoopSummary;
    fhirBundle: Bundle | undefined;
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
    summary: sealJson(cipher, "whoop_snapshots", "summary", id, snapshot.summary),
    fhirBundle: sealNullableJson(
      cipher,
      "whoop_snapshots",
      "fhirBundle",
      id,
      snapshot.fhirBundle ?? null,
    ),
  };
  return (ports?.database ?? database)().$transaction(async (tx) => {
    const { count } = await tx.whoopConnection.updateMany({
      where: linkRow(link),
      data: { lastSyncAt: new Date() },
    });
    if (count === 0) return false;
    await tx.whoopSnapshot.create({ data });
    return true;
  });
};

/** A usable access token and the link it belongs to, or null when not linked. */
const loadAccessTokenForUser = async (
  userId: string,
): Promise<Readonly<{ accessToken: string; link: SyncLink }> | null> => {
  const config = whoopAppConfig();
  if (!config) return null;

  const connection = await database().whoopConnection.findUnique({ where: { userId } });
  if (!connection) return null;
  const link: SyncLink = { id: connection.id, userId };

  // Tokens open only with the owner's unlocked vault (#341); locked, this throws.
  const cipher = await cipherForUser(userId);
  const open = (column: "accessTokenEnc" | "refreshTokenEnc") =>
    decryptWhoopSecret(
      openToken(cipher, TABLE, column, connection.id, connection[column]),
    );
  const refreshToken = open("refreshTokenEnc");
  const stillValid = connection.accessTokenExpiresAt.getTime() - Date.now() > 60_000;

  if (stillValid) {
    return { accessToken: open("accessTokenEnc"), link };
  }

  const tokens = await refreshWhoopToken(refreshToken, config);
  // Unlinked during the refresh: fetch nothing and store nothing.
  if (!(await storeSyncedWhoopTokens(link, tokens))) return null;
  return { accessToken: tokens.access_token, link };
};

/**
 * Fetches one Whoop sync and returns the summary with the step that stores it.
 * The snapshot and `lastSyncAt` are written only when `save` runs, which
 * `auditThenSave` does after the audit row.
 */
export const syncWhoopForUser = async (
  userId: string,
  options?: { readonly startDate?: string; readonly endDate?: string },
): Promise<PreparedSync<WhoopSummary>> => {
  const loaded = await loadAccessTokenForUser(userId);
  if (!loaded) throw new Error("Connect Whoop before syncing.");
  const { accessToken, link } = loaded;

  const { startDate, endDate } = resolveSyncDateWindow(options);
  const timestamps = syncWindowToUtcTimestamps({ startDate, endDate });

  const payload = await fetchWhoopWindow(accessToken, timestamps);

  const summary = buildWhoopSummary(payload, { startDate, endDate });

  let fhirBundle: Bundle | undefined;
  try {
    fhirBundle = buildWhoopFhirBundle(payload, {
      subjectKey: userId,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Summary still persists without a FHIR bundle.
    console.warn(
      "[whoop] FHIR bundle build skipped",
      error instanceof Error ? error.name : "unknown",
    );
  }

  const save = async () => {
    await saveWhoopSnapshot(link, { startDate, endDate, summary, fhirBundle });
  };

  return { synced: summary, save };
};

/**
 * Snapshots are read only while the account is linked, so rows an older
 * Unlink left behind never reach a prompt or a page.
 */
const linkedSnapshots = (userId: string) => ({
  userId,
  user: { whoopConnection: { isNot: null } },
});

export const getLatestWhoopSummary = async (
  userId: string,
  ports?: { readonly cipher?: (userId: string) => Promise<FieldCipher> },
): Promise<WhoopSummary | null> => {
  const snap = await database().whoopSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, summary: true },
  });

  if (!snap) return null;
  return openJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "whoop_snapshots",
    "summary",
    snap.id,
    snap.summary,
  ) as WhoopSummary;
};

/**
 * The FHIR bundle of the latest snapshot, opened, for the detail route only:
 * it never leaves the server, and the route sends a few aggregates of it.
 */
export const getLatestWhoopBundle = async (
  userId: string,
  ports?: { readonly cipher?: (userId: string) => Promise<FieldCipher> },
): Promise<unknown> => {
  const snap = await database().whoopSnapshot.findFirst({
    where: linkedSnapshots(userId),
    orderBy: { syncedAt: "desc" },
    select: { id: true, fhirBundle: true },
  });

  if (!snap) return null;
  return openNullableJson(
    await (ports?.cipher ?? cipherForUser)(userId),
    "whoop_snapshots",
    "fhirBundle",
    snap.id,
    snap.fhirBundle,
  );
};

export const getWhoopConnectionStatus = async (userId: string) => {
  const connection = await database().whoopConnection.findUnique({
    where: { userId },
    select: { linkedAt: true, lastSyncAt: true },
  });

  return {
    configured: whoopEnv() !== null,
    connected: connection !== null,
    linkedAt: connection?.linkedAt?.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
  };
};

/**
 * Unlink removes the account and everything synced from it in one transaction.
 * A snapshot left behind would still feed every personal chat turn. The
 * connection goes first: a sync saving at the same moment holds its row
 * (`saveWhoopSnapshot`), so this waits for it and the snapshot delete then
 * sees the snapshot it stored.
 */
export const disconnectWhoop = async (
  userId: string,
  ports?: { readonly database?: typeof database },
): Promise<void> => {
  const db = (ports?.database ?? database)();
  await db.$transaction([
    db.whoopConnection.deleteMany({ where: { userId } }),
    db.whoopSnapshot.deleteMany({ where: { userId } }),
  ]);
};
