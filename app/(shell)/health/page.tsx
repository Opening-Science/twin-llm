import type { Metadata } from "next";

import { HealthScreen } from "@/features/main-pages/health-screen";
import { HEALTH_COPY } from "@/features/main-pages/main-pages-copy";
import { scansOffHere } from "@/features/scan-viewer/scans-switch";

export const metadata: Metadata = { title: HEALTH_COPY.title };

/** Who is asking decides whether Scans is listed. */
export const dynamic = "force-dynamic";

/**
 * `/health`, the last of the four main pages: where each kind of data is. It
 * lists places only and reads no health data, so it needs no unlock; each
 * page it opens keeps its own gate.
 */
export default async function HealthPage() {
  return <HealthScreen scansOff={await scansOffHere()} />;
}
