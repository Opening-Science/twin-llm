import "server-only";

import { scanViewerEnv } from "@/infrastructure/env";

import { OUTLINES_FILE, outlinesSchema, type ScanOutlines } from "./manifest";
import {
  type OrganOnScan,
  organsForPage,
  type PageOrgan,
  scanForPage,
} from "./organ-on-scan";
import { listScans, readScanFile, resolveScanDir } from "./scan-store";
import { scansOffHere } from "./scans-switch";

export type OrganScanPorts = Readonly<{
  off: () => Promise<boolean>;
  list: () => ReturnType<typeof listScans>;
  /** What is outlined in a scan's pictures; null when it cannot be read. */
  outlines: (id: string) => Promise<ScanOutlines | null>;
}>;

const scanDir = () => resolveScanDir(scanViewerEnv().dataDir, process.cwd());

const readOutlinesHere = async (id: string): Promise<ScanOutlines | null> => {
  const file = await readScanFile(scanDir(), id, OUTLINES_FILE);
  if (file.state !== "ok") return null;
  try {
    const parsed = outlinesSchema.safeParse(
      JSON.parse(new TextDecoder().decode(file.bytes)),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const PORTS: OrganScanPorts = {
  off: () => scansOffHere(),
  list: () => listScans(scanDir()),
  outlines: readOutlinesHere,
};

/**
 * The open example scan that shows an organ page's organ, or null. Nothing is read from the
 * scan folder while the "CT scans" switch is off, and the outlines only of the scans that
 * name the organ.
 */
export const organScan = async (
  page: PageOrgan,
  ports: OrganScanPorts = PORTS,
): Promise<OrganOnScan | null> => {
  if (await ports.off()) return null;
  const list = await ports.list();
  if (list.state !== "ready") return null;
  const named = list.scans.flatMap((scan) =>
    scan.ok && organsForPage(scan.manifest.organs, page).length > 0
      ? [scan.manifest]
      : [],
  );
  const outlined = await Promise.all(
    named.map(async (manifest) => ({
      manifest,
      outlines: await ports.outlines(manifest.id),
    })),
  );
  return scanForPage(outlined, page);
};
