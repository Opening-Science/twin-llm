"use server";

import { answeringCatalogFor } from "@/features/agents/specialists-switch";
import { runnableSkills } from "@/features/skills/load-skills";
import { trackPromptSent } from "@/infrastructure/analytics-events";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { helpNeeded } from "@/infrastructure/crisis-check";
import { helpSentence } from "@/infrastructure/crisis-help";
import { ensureAppUser, findAppUserId } from "@/infrastructure/current-user";
import { serverEnv } from "@/infrastructure/env";
import { vaultRefusalForAction } from "@/infrastructure/vault-runtime";

import type { PickedModel } from "./conversation";
import type { StartTurnResult } from "./start-turn-result";
import { planTurn, SIGN_IN_SENTENCE } from "./turn-plan";
import { writeTurn } from "./turn-writer";

/**
 * Writes a prompt down before any model sees it (SERVER-SPEC 3.3): the
 * screen calls it on send, the onboarding starter on its first question.
 * A prompt that says someone may be in danger is not written down at all: the
 * caller gets the fixed help answer (docs/crisis-check.md), before anything else.
 * Display names the browser sends are ignored; the catalog names the rows.
 * Nothing is revalidated: the calling screen keeps its streams open, and the
 * thread list learns of a new thread from the client store.
 */
export const startTurn = async (
  input: Readonly<{
    threadId: string | null;
    prompt: string;
    models: readonly PickedModel[];
    skill?: string | null;
    label?: string | null;
    /** How many images the prompt carries; never the images (they are not kept). */
    imageCount?: number;
  }>,
): Promise<StartTurnResult> => {
  const help = helpNeeded(input.prompt);
  if (help !== null) return { ok: false, error: helpSentence(help), help };

  const actorId = await resolveActorId();
  if (actorId === null) return { ok: false, error: SIGN_IN_SENTENCE };
  const locked = await vaultRefusalForAction();
  if (locked !== null) return { ok: false, error: locked };

  const modelIds = input.models.map((model) => model.id);
  const planned = planTurn(
    {
      prompt: input.prompt,
      modelIds,
      skill: input.skill ?? null,
      label: input.label ?? null,
      imageCount: input.imageCount ?? 0,
    },
    await answeringCatalogFor(await findAppUserId(actorId), runnableSkills(), modelIds),
    serverEnv().LLM_PROVIDER,
  );
  if (!planned.ok) return planned;

  const owner = await ensureAppUser(actorId);
  const result = await writeTurn({
    ownerId: owner.id,
    threadId: input.threadId,
    plan: planned.plan,
    scheduleId: null,
  });
  if (result.ok) {
    trackPromptSent({
      clerkId: actorId,
      threadId: result.threadId,
      turnId: result.turnId,
      modelIds: planned.plan.models.map((model) => model.id),
    });
  }
  return result;
};
