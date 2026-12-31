"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { changeFeatureChoice } from "@/infrastructure/feature-switch-store";
import { SETTING_NOT_SAVED, type SettingSave } from "@/infrastructure/setting-save";
import { vaultRefusalForAction } from "@/infrastructure/vault-runtime";
import { append } from "@/packages/audit/append";

/**
 * One switch of the list of choices, changed on Settings (#1262). The page
 * sends the switch and its new value, never the whole list, so a page left
 * open cannot put back what was changed elsewhere since.
 */

const inputSchema = z.object({ id: z.string().max(64), on: z.boolean() }).strict();

export const saveFeatureChoice = async (input: unknown): Promise<SettingSave> => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID", error: SETTING_NOT_SAVED };
  const locked = await vaultRefusalForAction();
  if (locked !== null) return { ok: false, code: "LOCKED", error: locked };
  const actor = await resolveActorId();
  if (actor === null) {
    return { ok: false, code: "SIGNED_OUT", error: "Sign in to keep your choice." };
  }
  const result = await changeFeatureChoice(
    { actor, userId: (await ensureAppUser(actor)).id, ...parsed.data },
    { audit: (event) => append(database(), event) },
  );
  // Every layout, not Settings alone: the root one tells the open page's
  // statistics client whether it may send.
  if (result.ok) revalidatePath("/", "layout");
  return result;
};
