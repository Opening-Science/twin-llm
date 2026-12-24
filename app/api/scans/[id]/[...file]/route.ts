import { createScanFileHandler } from "@/features/scan-viewer/scan-file-handler";
import { readScanFile, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scanViewerEnv } from "@/infrastructure/env";

export const GET = createScanFileHandler({
  readScanFile: (id, path) =>
    readScanFile(resolveScanDir(scanViewerEnv().dataDir, process.cwd()), id, path),
});
