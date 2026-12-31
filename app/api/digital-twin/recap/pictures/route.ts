import { randomUUID } from "node:crypto";

import { createRecapPictureHandler } from "@/features/digital-twin/recap/recap-picture-handler";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { dataMode } from "@/infrastructure/data-mode";
import { recordDisclosure } from "@/infrastructure/disclosure-ledger-runtime";
import { withUnlocked } from "@/infrastructure/vault-runtime";

/** Writes the ledger entry of a Twin Recap picture before it is saved or shared. */
export const POST = withUnlocked(
  createRecapPictureHandler({
    resolveActorId,
    recordDisclosure,
    dataMode,
    newId: randomUUID,
  }),
);
