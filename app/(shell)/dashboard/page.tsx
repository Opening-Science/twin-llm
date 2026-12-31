import { readConnectorSummaries } from "@/features/connectors/connector-summaries";
import { threadsForViewer } from "@/features/app-shell/load-threads";
import { DashboardScreen } from "@/features/dashboard/dashboard-screen";
import { HealthMapCard } from "@/features/health-map/health-map-card";
import { RecentChats } from "@/features/dashboard/recent-chats";
import { DayGlanceCard } from "@/features/digital-twin/day/glance/day-glance-card";
import {
  getGoogleHealthConnectionStatus,
  getLatestGoogleHealthSummary,
} from "@/features/google-health/connection";
import {
  getLatestOuraSummary,
  getOuraConnectionStatus,
} from "@/features/oura/connection";
import { lockedScreen } from "@/features/vault/page-gate";
import { WearablesOverview } from "@/features/wearables/wearables-overview";
import {
  getLatestWhoopSummary,
  getWhoopConnectionStatus,
} from "@/features/whoop/connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser, findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import {
  googleHealthEnv,
  isAppMode,
  isAuthDisabled,
  ouraEnv,
  serverEnv,
  whoopEnv,
} from "@/infrastructure/env";
import { auditPersonalRead } from "@/infrastructure/personal-read-audit";
import { append } from "@/packages/audit/append";
import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";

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

/** The wearables section: what Connectors reads, under the Dashboard's own audit row. */
const loadWearables = async (clerkId: string | null, appUserId: string | null) => {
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
    readConnectorSummaries(summaryDeps, clerkId, appUserId, "dashboard-page"),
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

/**
 * The dashboard reads the person's own wearables and threads, so while the
 * data is locked (#142) it shows the unlock screen like every other personal
 * page.
 */
export default async function DashboardPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const clerkId = await resolveActorId();
  let appUserId = clerkId ? await findAppUserId(clerkId) : null;
  if (clerkId && !appUserId && isAuthDisabled()) {
    appUserId = (await ensureAppUser(clerkId)).id;
  }
  // The gate above has passed, so thread titles may be opened, as the sidebar does.
  const [wearables, threads] = await Promise.all([
    loadWearables(clerkId, appUserId),
    threadsForViewer(appUserId),
  ]);
  return (
    <DashboardScreen
      slots={{
        wearables: <WearablesOverview {...wearables} appMode={isAppMode()} />,
        twin: <DayGlanceCard />,
        map: <HealthMapCard map={syntheticPersonMap()} />,
        chat: <RecentChats threads={threads} />,
      }}
    />
  );
}
