import {
  importScannerExport,
  requireSubjectForUser,
} from "@/features/vitronic/connection";
import { createVitronicImportHandler } from "@/features/vitronic/import-handler";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { vitronicEnv } from "@/infrastructure/env";
import { withUnlocked } from "@/infrastructure/vault-runtime";

export const POST = withUnlocked(
  createVitronicImportHandler({
    vitronicEnv,
    resolveActorId,
    findAppUserId,
    requireSubjectForUser,
    importScannerExport,
    logError: (message, errorName) => console.error(message, errorName),
  }),
);
