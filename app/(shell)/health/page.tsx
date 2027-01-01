import type { Metadata } from "next";

import { HealthScreen } from "@/features/main-pages/health-screen";
import { HEALTH_COPY } from "@/features/main-pages/main-pages-copy";
import { scansOffHere } from "@/features/scan-viewer/scans-switch";
import { lockedScreen } from "@/features/vault/page-gate";
import { newestLinkedReadings } from "@/features/wearables/latest-readings";
import { resolveActorId } from "@/infrastructure/auth-actor";

import { appUserFor, linkedOf, loadWearablesForPage } from "../wearables-for-page";

export const metadata: Metadata = { title: HEALTH_COPY.title };

/** Who is asking decides the values, and whether Scans is listed. */
export const dynamic = "force-dynamic";

/**
 * `/health`, the last of the four main pages: the newest value of each kind,
 * then where each kind of data is. It reads the person's wearables, so it
 * shows the unlock screen while the data is locked (#142), and each view is
 * written to the personal-read log like Today's.
 */
export default async function HealthPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const clerkId = await resolveActorId();
  const [wearables, scansOff] = await Promise.all([
    appUserFor(clerkId).then((id) => loadWearablesForPage(clerkId, id, "health-page")),
    scansOffHere(),
  ]);
  return (
    <HealthScreen
      readings={newestLinkedReadings(linkedOf(wearables.statuses), wearables.summaries)}
      scansOff={scansOff}
    />
  );
}
