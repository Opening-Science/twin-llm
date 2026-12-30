"use server";

import { startTurn } from "@/features/compare/start-turn";
import { bindToSubject } from "@/features/compare/suggestion-send";
import {
  ORGAN_LOOKUP_TOOL,
  organAskLoincs,
  organAskModels,
  organAskSubject,
  organQuestion,
  type OrganAskInput,
  type OrganAskResult,
} from "@/features/digital-twin/organ/organ-ask";
import { ORGAN_PAGE_COPY } from "@/features/digital-twin/organ/organ-page-copy";
import { starterModels } from "@/features/onboarding/starter-models";
import { runnableSkills } from "@/features/skills/load-skills";
import { dataMode } from "@/infrastructure/data-mode";
import { fetchChatCatalog } from "@/infrastructure/fetch-model-catalog";

/** What the browser sent is a string or it is nothing. */
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Opens a new chat with a question typed on an organ's page (#1336), on the
 * default text models, through the chat's own `startTurn`: so it needs a
 * signed-in person, refuses while the vault is locked, and is written down
 * like any other turn. The organ is named in the prompt, and in synthetic
 * mode so is the synthetic person the page shows, exactly as a question typed
 * in a synthetic chat names them; the chat's own rules then decide what may
 * be read. Nothing of the picture is sent: the model does not see it.
 */
export const askAboutOrgan = async (input: OrganAskInput): Promise<OrganAskResult> => {
  // Only a synthetic person is ever named, and never in personal mode.
  const subject = organAskSubject(input?.subjectRef, dataMode() === "personal");
  const loincs = organAskLoincs(input?.loincs, subject);
  const typed = organQuestion(text(input?.organ), text(input?.question), loincs);
  if (typed === null) return { ok: false, error: ORGAN_PAGE_COPY.askEmpty };
  const send = bindToSubject(typed, subject);

  const skills = runnableSkills();
  const catalog = await fetchChatCatalog(skills);
  if (!catalog || catalog.length === 0) {
    return { ok: false, error: ORGAN_PAGE_COPY.askNoModels };
  }
  const result = await startTurn({
    threadId: null,
    prompt: send.prompt,
    models:
      organAskModels(
        catalog,
        typed.label,
        (skill) =>
          loincs.length === 0 ||
          skills.some(
            ({ name, tools }) => name === skill && tools.includes(ORGAN_LOOKUP_TOOL),
          ),
      ) ?? starterModels(catalog, typed.label),
    label: send.label,
  });
  return result.ok
    ? { ok: true, threadId: result.threadId }
    : { ok: false, error: result.error };
};
