import { ScanScreen } from "@/features/scan-viewer/scan-screen";
import { listScans, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scanViewerEnv } from "@/infrastructure/env";

/** Reads the scan folder on every request; open data only, nothing personal. */
export const dynamic = "force-dynamic";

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
      organ={
        typeof organ === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(organ) ? organ : null
      }
    />
  );
}
