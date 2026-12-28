import { requestedSubjectLabel } from "@/features/compare/suggestions";
import { createSuggestionsHandler } from "@/features/compare/suggestions-handler";
import { wearableReadings } from "@/features/chat/show-view-tool";
import { wearableReadingsOff } from "@/features/chat/wearable-context";
import { personLabel } from "@/infrastructure/person-label";
import { getLatestGoogleHealthSummary } from "@/features/google-health/connection";
import { loadChatDisabledSources } from "@/features/onboarding/onboarding-store";
import { getLatestOuraSummary } from "@/features/oura/connection";
import { getLatestWhoopSummary } from "@/features/whoop/connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { utcDay } from "@/infrastructure/day-key";
import { serverEnv } from "@/infrastructure/env";
import { featureAllowedOnceRead } from "@/infrastructure/feature-switch-store";
import { keyFamily } from "@/infrastructure/prompt-key-selection";
import { DEMO_SUBJECT_WHERE } from "@/packages/query-tools/synthetic-display";
import { runCoverage, runWearableCoverage } from "@/packages/query-tools/tools";
import { withUnlocked } from "@/infrastructure/vault-runtime";

/**
 * Suggested first questions for an empty chat. The synthetic subject is the
 * Demo's first person in subject_ref order, as the Body twin numbers them;
 * the coverage read itself runs under the chat's scope and audit. A subject
 * page's "Ask about this subject" asks for its own subject instead; the scope
 * check in the coverage read decides whether it may be read. The heading
 * names one of the Demo's people as the chat's link to them does. The
 * "Suggested questions" feature switch is asked first: off means no read,
 * and so does a switch that cannot be read.
 */
export const GET = withUnlocked(
  createSuggestionsHandler({
    resolveActorId,
    switchedOff: async (actor) =>
      !(await featureAllowedOnceRead(await findAppUserId(actor), "suggested-questions")),
    dataMode: () => serverEnv().DATA_MODE,
    findSubject: async (requested) => {
      if (requested !== null) {
        const demo = await database().subject.findFirst({
          where: { ...DEMO_SUBJECT_WHERE, subjectRef: requested },
          select: { subjectRef: true },
        });
        const before =
          demo === null
            ? null
            : await database().subject.count({
                where: { ...DEMO_SUBJECT_WHERE, subjectRef: { lt: requested } },
              });
        return { ref: requested, label: requestedSubjectLabel(requested, before) };
      }
      const first = await database().subject.findFirst({
        where: DEMO_SUBJECT_WHERE,
        select: { subjectRef: true },
        orderBy: { subjectRef: "asc" },
      });
      return first ? { ref: first.subjectRef, label: personLabel(0) } : null;
    },
    cohortCoverage: (scope, input) => runCoverage(scope, input),
    wearablesOff: async (actor) => {
      const appUserId = await findAppUserId(actor);
      return (
        appUserId !== null &&
        wearableReadingsOff(await loadChatDisabledSources(appUserId))
      );
    },
    loadWearables: async (actor) => {
      const appUserId = await findAppUserId(actor);
      if (!appUserId) return null;
      const [oura, whoop, googleHealth] = await Promise.all([
        getLatestOuraSummary(appUserId),
        getLatestWhoopSummary(appUserId),
        getLatestGoogleHealthSummary(appUserId),
      ]);
      const summaries = { oura, whoop, googleHealth, vitronic: null };
      const keys = [
        ...(oura?.metrics ?? []),
        ...(whoop?.metrics ?? []),
        ...(googleHealth?.metrics ?? []),
      ].map((metric) => keyFamily(metric.key));
      return { keys, readings: wearableReadings(summaries) };
    },
    wearableCoverage: (scope, input, readings) =>
      runWearableCoverage(scope, input, readings),
    today: () => utcDay(new Date()),
    logError: console.error,
  }),
);
