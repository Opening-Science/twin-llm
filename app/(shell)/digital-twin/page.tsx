import { TwinHeroEntry } from "@/features/digital-twin/digital-twin-frame";
import { lockedScreen } from "@/features/vault/page-gate";
import { twinLink } from "@/features/digital-twin/twin-link";
import { yourDayKit } from "@/features/digital-twin/day/data/your-day-kit";
import { pictureOf, type ScanManifest } from "@/features/scan-viewer/manifest";
import { listScans, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scansOffHere } from "@/features/scan-viewer/scans-switch";
import { scanViewerEnv, vitronicEnv } from "@/infrastructure/env";
import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";

import { SlicesOnBody } from "./slices-on-body";

/**
 * The open example scans for Slices: none while the "CT scans" switch is off, so then no
 * scan folder is read and the page offers no Slices.
 */
const scansForBody = async (): Promise<readonly ScanManifest[]> => {
  if (await scansOffHere()) return [];
  const list = await listScans(resolveScanDir(scanViewerEnv().dataDir, process.cwd()));
  return list.state === "ready"
    ? list.scans.flatMap((scan) => (scan.ok ? [pictureOf(scan.manifest)] : []))
    : [];
};

/**
 * The twin reads Self through personal routes, so while the data is locked
 * (#142) this page shows the unlock screen like every other personal page.
 * Without it, the subjects call is refused and the picker offers only the
 * Demo body, with no word on why.
 *
 * `?focus=<organ>` opens on that organ, with `&subject=demo` on the demo body, and
 * `?focus=heart&view=ct-reference` in the CT reference view (`twin-link.ts`).
 *
 * Slices, beside Body and Organs, shows the installed open-data scans.
 */
export default async function DigitalTwinPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{
    focus?: string | string[];
    subject?: string | string[];
    view?: string | string[];
  }>;
}>) {
  const locked = await lockedScreen({ headingLevel: 2 });
  if (locked) return locked;
  // The demo person's latest night, for the kit cards beside the body (#985).
  const last = DEMO_TEN_DAYS.at(-1);
  const kit =
    last === undefined
      ? null
      : (yourDayKit(
          demoReplayDays(DEMO_PERSON_A),
          { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE },
          [last],
        )[last] ?? null);
  const scans = await scansForBody();
  // A boolean only: no env value leaves the server.
  return (
    <TwinHeroEntry
      bodyLoopConfigured={vitronicEnv() !== null}
      kit={kit}
      link={twinLink(await searchParams)}
      slices={scans.length === 0 ? null : <SlicesOnBody scans={scans} />}
    />
  );
}
