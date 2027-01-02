import "server-only";

import { scanViewerEnv } from "@/infrastructure/env";

import { pictureOf, type ScanManifest } from "./manifest";
import { listScans, resolveScanDir } from "./scan-store";
import { scansOffHere } from "./scans-switch";

type BodyScansPorts = Readonly<{
  off: () => Promise<boolean>;
  list: () => ReturnType<typeof listScans>;
}>;

const PORTS: BodyScansPorts = {
  off: () => scansOffHere(),
  list: () => listScans(resolveScanDir(scanViewerEnv().dataDir, process.cwd())),
};

/**
 * The open example scans for Slices on Body: none while the "CT scans" switch is off, so
 * then no scan folder is read and the page offers no Slices. One that cannot be read is
 * left out.
 */
export const scansForBody = async (
  ports: BodyScansPorts = PORTS,
): Promise<readonly ScanManifest[]> => {
  if (await ports.off()) return [];
  const list = await ports.list();
  return list.state === "ready"
    ? list.scans.flatMap((scan) => (scan.ok ? [pictureOf(scan.manifest)] : []))
    : [];
};
