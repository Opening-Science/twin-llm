import "server-only";

import { readConnectorSummaries } from "@/features/connectors/connector-summaries";
import { pageReadings } from "@/features/digital-twin/today/demo-readings";
import {
  getGoogleHealthConnectionStatus,
  getLatestGoogleHealthSummary,
} from "@/features/google-health/connection";
import {
  getLatestOuraSummary,
  getOuraConnectionStatus,
} from "@/features/oura/connection";
import {
  getLatestWhoopSummary,
  getWhoopConnectionStatus,
} from "@/features/whoop/connection";
import { ensureAppUser, findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import {
  googleHealthEnv,
  isAuthDisabled,
  ouraEnv,
  serverEnv,
  whoopEnv,
} from "@/infrastructure/env";
import { auditPersonalRead } from "@/infrastructure/personal-read-audit";
import { append } from "@/packages/audit/append";

/** The account of the signed-in person; made on first use where sign-in is off. */
export const appUserFor = async (clerkId: string | null): Promise<string | null> => {
  if (clerkId === null) return null;
  const known = await findAppUserId(clerkId);
  return known === null && isAuthDisabled() ? (await ensureAppUser(clerkId)).id : known;
};

/** Summaries for this page view, audited in personal mode (#223). */
const summaryDeps = {
  isPersonalMode: () => serverEnv().DATA_MODE === "personal",
  getLatestOuraSummary,
  getLatestWhoopSummary,
  getLatestGoogleHealthSummary,
  auditPersonalRead: auditPersonalRead((input) => append(database(), input)),
};

const notLinked = (configured: boolean) => ({
  configured,
  connected: false,
  linkedAt: null,
  lastSyncAt: null,
});

/**
 * What Connectors reads of the person's wearables, for the Dashboard, Today
 * and Health, each under its own audit row (`purpose`). A page must pass the unlock
 * gate before it calls this.
 */
export const loadWearablesForPage = async (
  clerkId: string | null,
  appUserId: string | null,
  purpose: "dashboard-page" | "today-page" | "health-page",
) => {
  if (!clerkId || !appUserId) {
    return {
      statuses: {
        oura: notLinked(ouraEnv() !== null),
        whoop: notLinked(whoopEnv() !== null),
        "google-health": notLinked(googleHealthEnv() !== null),
      },
      summaries: { oura: null, whoop: null, "google-health": null },
    };
  }
  const [oura, whoop, googleHealth, summaries] = await Promise.all([
    getOuraConnectionStatus(appUserId),
    getWhoopConnectionStatus(appUserId),
    getGoogleHealthConnectionStatus(appUserId),
    readConnectorSummaries(summaryDeps, clerkId, appUserId, purpose),
  ]);
  return {
    statuses: { oura, whoop, "google-health": googleHealth },
    summaries: {
      oura: summaries.ouraSummary,
      whoop: summaries.whoopSummary,
      "google-health": summaries.googleHealthSummary,
    },
  };
};

type Wearables = Awaited<ReturnType<typeof loadWearablesForPage>>;

/** The newest readings Today and Health show, from what was loaded above. */
export const newestForPage = ({ statuses, summaries }: Wearables) =>
  pageReadings({
    linked: {
      oura: statuses.oura.connected,
      whoop: statuses.whoop.connected,
      "google-health": statuses["google-health"].connected,
    },
    summaries,
    dataMode: serverEnv().DATA_MODE,
  });
