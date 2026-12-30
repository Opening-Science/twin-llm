import { createWearableSyncHandler } from "@/features/wearables/sync-handler";
import {
  getSubjectWhoopStatus,
  requireOtherSubject,
  syncWhoopForSubject,
} from "@/features/whoop/subject-connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { recordDisclosure } from "@/infrastructure/disclosure-ledger-runtime";
import { whoopEnv } from "@/infrastructure/env";
import { auditPersonalRead } from "@/infrastructure/personal-read-audit";
import { append } from "@/packages/audit/append";
import { withUnlocked } from "@/infrastructure/vault-runtime";

type RouteContext = { params: Promise<{ subjectId: string }> };

/** The owner's Whoop sync, pointed at one subject's link. */
export const POST = withUnlocked(async (request: Request, context: RouteContext) => {
  const { subjectId } = await context.params;
  return createWearableSyncHandler({
    provider: "whoop",
    isConfigured: () => Boolean(whoopEnv()),
    resolveActorId,
    findAppUserId,
    isConnected: async (userId) =>
      (await getSubjectWhoopStatus(userId, subjectId)).connected,
    sync: async (userId, { startDate, endDate }) => {
      await requireOtherSubject(userId, subjectId);
      return syncWhoopForSubject(userId, subjectId, { startDate, endDate });
    },
    auditPersonalRead: auditPersonalRead((input) => append(database(), input)),
    recordDisclosure,
    logError: console.error,
  })(request);
});
