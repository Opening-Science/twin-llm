import { createSubjectWhoopSummaryHandler } from "@/features/whoop/subject-handlers";
import {
  getLatestSubjectWhoopSummary,
  requireOtherSubject,
} from "@/features/whoop/subject-connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { auditPersonalRead } from "@/infrastructure/personal-read-audit";
import { append } from "@/packages/audit/append";
import { withUnlocked } from "@/infrastructure/vault-runtime";

export const GET = withUnlocked(
  createSubjectWhoopSummaryHandler({
    resolveActorId,
    findAppUserId,
    requireOtherSubject,
    getLatestSummary: getLatestSubjectWhoopSummary,
    auditPersonalRead: auditPersonalRead((input) => append(database(), input)),
    logError: console.error,
  }),
);
