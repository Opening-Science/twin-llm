import {
  CT_FOCUS_ORGANS,
  twinCtHref,
  twinOrganHref,
} from "@/features/digital-twin/twin-link";
import { ScanScreen, ScansOffScreen } from "@/features/scan-viewer/scan-screen";
import { listScans, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scansOffHere } from "@/features/scan-viewer/scans-switch";
import { scanViewerEnv } from "@/infrastructure/env";
import { statCtReference } from "@/packages/anatomy/atlas-store";
import { CT_REFERENCE_SOURCE } from "@/packages/anatomy/skeletons";
import { TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";

/** Reads the scan folder on every request; open data only, nothing personal. */
export const dynamic = "force-dynamic";

/** Each organ on the body page, on the demo body: every scan here is another person's. */
const DEMO_ORGAN_HREFS = Object.fromEntries(
  TWIN_FOCUS_ORGANS.map((organ) => [organ, twinOrganHref(organ, { demo: true })]),
);

/** The CT reference view on each organ it can turn to, and the scan it was built from. */
const SCAN_IN_3D = {
  source: CT_REFERENCE_SOURCE,
  hrefs: Object.fromEntries(CT_FOCUS_ORGANS.map((organ) => [organ, twinCtHref(organ)])),
};

export default async function ScansPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await scansOffHere()) return <ScansOffScreen />;
  const { scan, organ } = await searchParams;
  const [list, ctReference] = await Promise.all([
    listScans(resolveScanDir(scanViewerEnv().dataDir, process.cwd())),
    // As /api/anatomy/status answers it: the pinned build is here, byte for byte.
    statCtReference(),
  ]);
  return (
    <ScanScreen
      list={list}
      chosen={typeof scan === "string" ? scan : null}
      demoOrganHrefs={DEMO_ORGAN_HREFS}
      scanIn3d={ctReference ? SCAN_IN_3D : null}
      organ={
        typeof organ === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(organ) ? organ : null
      }
    />
  );
}
