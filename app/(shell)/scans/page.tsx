import { twinOrganHref } from "@/features/digital-twin/twin-link";
import { ScanScreen } from "@/features/scan-viewer/scan-screen";
import { listScans, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scanViewerEnv } from "@/infrastructure/env";
import { TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";

/** Reads the scan folder on every request; open data only, nothing personal. */
export const dynamic = "force-dynamic";

/** Each organ on the body page, on the demo body: every scan here is another person's. */
const DEMO_ORGAN_HREFS = Object.fromEntries(
  TWIN_FOCUS_ORGANS.map((organ) => [organ, twinOrganHref(organ, { demo: true })]),
);

export default async function ScansPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { scan, organ } = await searchParams;
  const list = await listScans(resolveScanDir(scanViewerEnv().dataDir, process.cwd()));
  return (
    <ScanScreen
      list={list}
      chosen={typeof scan === "string" ? scan : null}
      demoOrganHrefs={DEMO_ORGAN_HREFS}
      organ={
        typeof organ === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(organ) ? organ : null
      }
    />
  );
}
