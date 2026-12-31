import { deleteScan } from "@/features/vitronic/delete-scan";
import { createScanDeleteHandler } from "@/features/vitronic/delete-scan-handler";
import { scanDeleteStore } from "@/features/vitronic/delete-scan-store";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { withUnlocked } from "@/infrastructure/vault-runtime";

export const DELETE = withUnlocked(
  createScanDeleteHandler({
    resolveActorId,
    findAppUserId,
    deleteScan: (request) => deleteScan(scanDeleteStore(), request),
  }),
);
