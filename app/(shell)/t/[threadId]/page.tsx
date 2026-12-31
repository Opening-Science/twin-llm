import type { Metadata } from "next";

import { listedCatalogFor } from "@/features/agents/specialists-switch";
import { CompareScreen } from "@/features/compare/compare-screen";
import { chatSettings, uncheckedAnswersSetting } from "@/features/compare/chat-settings";
import { loadPromptSourceFacts } from "@/features/compare/prompt-source-facts";
import { skillCommand } from "@/features/commands/registry";
import { ownedThread } from "@/features/compare/thread-reads";
import { scheduledStillWriting } from "@/features/compare/turn-updates";
import { ThreadTitle } from "@/features/app-shell/open-thread";
import { skillsFor } from "@/features/skills/user-skill-store";
import { runnableSkills } from "@/features/skills/load-skills";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { lockedScreen } from "@/features/vault/page-gate";

/** A thread is private to its owner; search engines get nothing either way. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * A saved thread, for its owner only (`owned-thread.ts`). Anyone else gets the
 * same 404 as an id that never existed; `layout.tsx` has already settled that
 * before this renders. A follow-up starts in the mode, models and effort of the
 * last turn (`initialModelIds`, `initialEffort` in `chat-mode.ts`), so the
 * thread carries on where it stopped.
 */
export default async function ThreadPage({
  params,
}: Readonly<{ params: Promise<{ threadId: string }> }>) {
  const locked = await lockedScreen();
  if (locked) return locked;
  const { threadId } = await params;
  const actor = await resolveActorId();
  const appUserId = actor === null ? null : await findAppUserId(actor);
  const [thread, catalog, skills, sourceFacts, uncheckedAnswers] = await Promise.all([
    ownedThread(threadId),
    listedCatalogFor(appUserId, runnableSkills()),
    skillsFor(appUserId),
    loadPromptSourceFacts(appUserId, false),
    uncheckedAnswersSetting(),
  ]);

  return (
    <>
      <ThreadTitle threadId={thread.id} title={thread.title} />
      <CompareScreen
        // Remounts once a scheduled run's answer is written (#54), or answers without
        // a source are shown or withheld, with the stored rows.
        key={`${thread.id}:${scheduledStillWriting(thread.turns) ? "writing" : "settled"}:${uncheckedAnswers}`}
        catalog={catalog}
        threadId={thread.id}
        initialTurns={thread.turns}
        skills={skills.map(skillCommand)}
        sourceFacts={sourceFacts}
        uncheckedAnswers={uncheckedAnswers}
        {...chatSettings()}
      />
    </>
  );
}
