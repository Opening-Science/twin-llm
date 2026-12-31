import "server-only";

import { answeringCatalogFor } from "@/features/agents/specialists-switch";
import { markModelResponseFailed } from "@/features/chat/persist-model-response";
import { publicProviderFailure } from "@/features/chat/public-provider-failure";
import { runnableSkills } from "@/features/skills/load-skills";
import { statusOf } from "@/infrastructure/answer-state";
import { database } from "@/infrastructure/database";
import { serverEnv } from "@/infrastructure/env";

import { startAnswer } from "./answer-runtime";
import { createScheduledTurn } from "./scheduled-turn";
import { writeTurn } from "./turn-writer";

/**
 * The scheduled turn bound to the real catalog, database and answer start;
 * `instrumentation.ts` hands it to the task scheduler. It cannot be stopped,
 * and it passes no thinking capability.
 */
export const runScheduledTurn = createScheduledTurn({
  catalog: (appUserId, requested) =>
    answeringCatalogFor(appUserId, runnableSkills(), [requested]),
  provider: () => serverEnv().LLM_PROVIDER,
  writeTurn,
  startAnswer: (actorId, appUserId, call, agent) =>
    startAnswer(actorId, appUserId, call, agent),
  markFailed: markModelResponseFailed,
  storedStatus: async (target) => {
    const row = await database().answer.findUnique({
      where: {
        exchangeId_answererRef: {
          exchangeId: target.turnId,
          answererRef: target.modelId,
        },
      },
      select: { state: true },
    });
    return row === null ? null : statusOf(row.state);
  },
  logError: (message, detail) => {
    console.error(`[tasks] ${message}`, publicProviderFailure(detail));
  },
});
