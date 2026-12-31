import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { database } from "@/infrastructure/database";
import { appendInTransaction } from "@/packages/audit/append";
import { removeGlb } from "@/packages/vitronic/glb";

import type { ScanDeleteStore } from "./delete-scan";

/** The database and the scan folder behind `deleteScan`. */
export const scanDeleteStore = (db: () => PrismaClient = database): ScanDeleteStore => ({
  find: ({ userId, subjectId, viatarId }) =>
    db().vitronicSnapshot.findFirst({
      where: { subjectId, viatarId, userId, subject: { userId } },
      select: { id: true, subjectId: true, viatarId: true, glbSha256: true },
    }),
  modelUsedElsewhere: async (userId, sha, exceptScanId) =>
    (await db().vitronicSnapshot.count({
      where: { userId, glbSha256: sha, id: { not: exceptScanId } },
    })) > 0,
  removeModel: removeGlb,
  removeRow: (userId, scan, entry) =>
    db().$transaction(async (tx) => {
      const { count } = await tx.vitronicSnapshot.deleteMany({
        where: { id: scan.id, userId, glbSha256: scan.glbSha256 },
      });
      if (count !== 1) return false;
      const subject = { id: scan.subjectId, userId };
      await tx.vitronicSubject.updateMany({
        where: { ...subject, defaultViatarId: scan.viatarId },
        data: { defaultViatarId: null },
      });
      // Only a person the scanner knows: nothing else brings a scan back by itself.
      await tx.vitronicSubject.updateMany({
        where: {
          ...subject,
          probandId: { not: null },
          NOT: { removedViatarIds: { has: scan.viatarId } },
        },
        data: { removedViatarIds: { push: scan.viatarId } },
      });
      await appendInTransaction(tx, entry);
      return true;
    }),
});
