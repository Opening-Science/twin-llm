import { threadsForViewer } from "@/features/app-shell/load-threads";
import { DashboardScreen } from "@/features/dashboard/dashboard-screen";
import { HealthMapCard } from "@/features/health-map/health-map-card";
import { RecentChats } from "@/features/dashboard/recent-chats";
import { DayGlanceCard } from "@/features/digital-twin/day/glance/day-glance-card";
import { lockedScreen } from "@/features/vault/page-gate";
import { WearablesOverview } from "@/features/wearables/wearables-overview";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { isAppMode } from "@/infrastructure/env";
import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";

import { appUserFor, loadWearablesForPage } from "../wearables-for-page";

/**
 * The dashboard reads the person's own wearables and threads, so while the
 * data is locked (#142) it shows the unlock screen like every other personal
 * page.
 */
export default async function DashboardPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const clerkId = await resolveActorId();
  const appUserId = await appUserFor(clerkId);
  // The gate above has passed, so thread titles may be opened, as the ask page does.
  const [wearables, threads] = await Promise.all([
    loadWearablesForPage(clerkId, appUserId, "dashboard-page"),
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
