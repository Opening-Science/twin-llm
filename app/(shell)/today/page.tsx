import type { Metadata } from "next";

import { DayGlanceCard } from "@/features/digital-twin/day/glance/day-glance-card";
import { TodayTwin } from "@/features/digital-twin/today/today-twin";
import { TODAY_COPY } from "@/features/main-pages/main-pages-copy";
import { TodayScreen } from "@/features/main-pages/today-screen";
import { lockedScreen } from "@/features/vault/page-gate";
import { firstLinkedReadings } from "@/features/wearables/latest-readings";
import { OVERVIEW_LINK, overviewEmptyText } from "@/features/wearables/overview-copy";
import { WearablesOverview } from "@/features/wearables/wearables-overview";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { isAppMode } from "@/infrastructure/env";
import { isoLocalDate } from "@/infrastructure/format-measure";

import { appUserFor, loadWearablesForPage } from "../wearables-for-page";

export const metadata: Metadata = { title: TODAY_COPY.title };

/**
 * `/today`, the first of the four main pages: the person's newest readings and charts, then
 * Your Day and Twin Recap, then the synthetic example day. It reads the
 * person's wearables, so it shows the unlock screen while the data is locked
 * (#142).
 */
export default async function TodayPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const clerkId = await resolveActorId();
  const wearables = await loadWearablesForPage(
    clerkId,
    await appUserFor(clerkId),
    "today-page",
  );
  const linked = {
    oura: wearables.statuses.oura.connected,
    whoop: wearables.statuses.whoop.connected,
    "google-health": wearables.statuses["google-health"].connected,
  };
  const anyLinked = Object.values(linked).some(Boolean);
  const appMode = isAppMode();
  const anyConfigured = Object.values(wearables.statuses).some(
    ({ configured }) => configured,
  );
  return (
    <TodayScreen
      twin={<TodayTwin />}
      newest={firstLinkedReadings(linked, wearables.summaries)}
      today={isoLocalDate()}
      notLinked={
        anyLinked
          ? null
          : {
              text: overviewEmptyText({ anyConfigured, appMode }),
              // The Mac app can't link a wearable yet, so there is nothing to open.
              link: appMode && !anyConfigured ? null : OVERVIEW_LINK,
            }
      }
      readings={anyLinked ? <WearablesOverview {...wearables} appMode={appMode} /> : null}
      exampleDay={<DayGlanceCard />}
    />
  );
}
