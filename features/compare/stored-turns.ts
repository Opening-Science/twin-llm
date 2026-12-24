"use server";

import { vaultRefusalForAction } from "@/infrastructure/vault-runtime";

import { uncheckedAnswersSetting } from "./chat-settings";
import type { TurnState } from "./conversation";
import { loadOwnedThread } from "./owned-thread";
import { threadReads } from "./thread-reads";

/**
 * The person's own thread as stored, for a column whose live answer lost its
 * connection (#1012): the server keeps writing that answer, and the column
 * reads the row again until it is done, without reloading the page (a reload
 * would start the model again). Null while locked, or when the thread is not
 * the person's.
 */
export const readStoredTurns = async (
  threadId: string,
): Promise<readonly TurnState[] | null> => {
  if ((await vaultRefusalForAction()) !== null) return null;
  const thread = await loadOwnedThread(
    threadId,
    threadReads,
    await uncheckedAnswersSetting(),
  );
  return thread?.turns ?? null;
};
