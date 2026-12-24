import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { gbdCatalog, gbdImportSource } from "@/packages/gbd-local/store";

import type { GbdImported } from "./population";

/**
 * What the population view needs from the local GBD store: the cause and risk
 * ids in the imported rows and the latest import's day. Reads ids and names
 * only; no estimate leaves the store here.
 */
export const gbdImported = async (db: PrismaClient): Promise<GbdImported> => {
  const [catalog, source] = await Promise.all([gbdCatalog(db), gbdImportSource(db)]);
  return {
    causeIds: catalog.causes.map((entry) => entry.id),
    riskIds: catalog.risks.map((entry) => entry.id),
    importedOn: source.importedOn,
  };
};
