"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { isLocalOnly } from "@/infrastructure/env";
import { loadFeatureChoices } from "@/infrastructure/feature-switch-store";
import { storedFromChoices } from "@/infrastructure/feature-switches";
import { loadLiveSources } from "@/infrastructure/live-source-store";
import { vaultRefusalForAction } from "@/infrastructure/vault-runtime";
import { append } from "@/packages/audit/append";

import { saveFlowAnswers } from "./onboarding-save";
import {
  completeOnboarding,
  loadDisabledSources,
  loadTwinNotesOff,
  saveOnboarding,
} from "./onboarding-store";
import { MAX_INTEREST_LENGTH } from "./onboarding-steps";

/**
 * The writes the /start flow makes. Each one resolves the actor itself, so a
 * caller cannot save answers for someone else. Values are cleaned by the same
 * rules as every read; a failure is a sentence, never a database message.
 */

export type OnboardingSaveResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; error: string }>;

const saveInputSchema = z.object({
  answers: z.object({
    roles: z.array(z.string()).max(10),
    dataChoice: z.string().nullable(),
    interest: z.string().max(MAX_INTEREST_LENGTH * 2),
    disabledSources: z.array(z.string()).max(20),
    liveSources: z.array(z.string()).max(10).default([]),
    // Left out by a page loaded before this switch existed: the stored choice stays.
    twinNotesOff: z.boolean().optional(),
    featureChoices: z.array(z.string().max(64)).max(100).optional(),
  }),
  // What the page last knew of its switches, so only what changed on it is saved.
  loaded: z
    .object({
      disabledSources: z.array(z.string()).max(20),
      liveSources: z.array(z.string()).max(10),
      twinNotesOff: z.boolean(),
      featureChoices: z.array(z.string().max(64)).max(100).optional(),
    })
    .optional(),
  step: z.number().int(),
  complete: z.boolean(),
});

const NOT_SAVED = "Your choices weren't saved. Try again in a moment.";

const actorUserId = async (): Promise<string | null> => {
  const clerkId = await resolveActorId();
  return clerkId ? (await ensureAppUser(clerkId)).id : null;
};

export const saveOnboardingAnswers = async (
  input: unknown,
): Promise<OnboardingSaveResult> => {
  const parsed = saveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: NOT_SAVED };
  const locked = await vaultRefusalForAction();
  if (locked !== null) return { ok: false, error: locked };
  try {
    const actor = await resolveActorId();
    if (!actor) return { ok: false, error: "Sign in to keep your choices." };
    const userId = (await ensureAppUser(actor)).id;
    const result = await saveFlowAnswers(
      {
        loadSwitches: async () => {
          const [disabledSources, liveSources, twinNotesOff, choices] = await Promise.all(
            [
              loadDisabledSources(userId),
              loadLiveSources(userId),
              loadTwinNotesOff(userId),
              loadFeatureChoices(userId),
            ],
          );
          return {
            disabledSources,
            liveSources,
            twinNotesOff,
            featureChoices: storedFromChoices(choices),
          };
        },
        audit: (event) => append(database(), event),
        store: (answers) =>
          saveOnboarding(userId, {
            answers,
            step: parsed.data.step,
            complete: parsed.data.complete,
          }),
        logError: console.error,
      },
      {
        actor,
        answers: parsed.data.answers,
        loaded: parsed.data.loaded,
        localOnly: isLocalOnly(),
      },
    );
    if (!result.ok) return { ok: false, error: NOT_SAVED };
    const { answers, loaded } = parsed.data;
    // As on Settings: the root layout tells the open page's statistics client
    // whether it may send. Most saves change no switch and refresh nothing.
    if (String(answers.featureChoices) !== String(loaded?.featureChoices)) {
      revalidatePath("/", "layout");
    }
    return { ok: true };
  } catch (error) {
    console.error(
      "[onboarding] save failed",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, error: NOT_SAVED };
  }
};

/** Skip setup: the flow is done and the app opens as usual. */
export const skipOnboarding = async (): Promise<OnboardingSaveResult> => {
  const locked = await vaultRefusalForAction();
  if (locked !== null) return { ok: false, error: locked };
  try {
    const userId = await actorUserId();
    if (!userId) return { ok: false, error: "Sign in to keep your choices." };
    await completeOnboarding(userId);
    return { ok: true };
  } catch (error) {
    console.error(
      "[onboarding] skip failed",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, error: NOT_SAVED };
  }
};
