import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { database } from "@/infrastructure/database";
import { appendInTransaction } from "@/packages/audit/append";
import { removeGlb } from "@/packages/vitronic/glb";

import type { ScanDeleteStore } from "./delete-scan";

/** The database and the scan folder behind `deleteScan`. */
export const scanDeleteStore = (db: () => PrismaClient = database): ScanDeleteStore => ({
  removeModel: removeGlb,
  transaction: ({ userId, subjectId, viatarId }, work) =>
    db().$transaction(async (tx) => {
      const subject = { id: subjectId, userId };
      return work({
        find: async () => {
          // The subject row is written (unchanged) first, as a sync does: one waits for
          // the other, and both take their locks in the same order.
          await tx.vitronicSubject.updateMany({ where: subject, data: { userId } });
          return tx.vitronicSnapshot.findFirst({
            where: { subjectId, viatarId, userId, subject: { userId } },
            select: { id: true, subjectId: true, viatarId: true, glbSha256: true },
          });
        },
        removeRow: async (scan) => {
          const { count } = await tx.vitronicSnapshot.deleteMany({
            where: { id: scan.id, userId, glbSha256: scan.glbSha256 },
          });
          if (count !== 1) return false;
          await tx.vitronicSubject.updateMany({
            where: { ...subject, defaultViatarId: viatarId },
            data: { defaultViatarId: null },
          });
          // Kept for a person without a scanner number too: one may be added later.
          await tx.vitronicSubject.updateMany({
            where: { ...subject, NOT: { removedViatarIds: { has: viatarId } } },
            data: { removedViatarIds: { push: viatarId } },
          });
          return true;
        },
        log: (entry) => appendInTransaction(tx, entry),
        modelUsed: async (sha) =>
          (await tx.vitronicSnapshot.count({ where: { userId, glbSha256: sha } })) > 0,
      });
    }),
});
