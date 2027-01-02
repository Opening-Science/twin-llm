import { headers } from "next/headers";

import { gbdFiguresImported } from "@/features/chat/gbd-local-tool-deps";
import { saveLiveSourceChoice } from "@/features/connectors/live-source-actions";
import { saveNotesLoading } from "@/features/memory/note-actions";
import { notesOff } from "@/features/memory/note-store";
import { sourceAvailability } from "@/features/onboarding/connect-rows";
import { dataModeSentence, HOW_TO_SWITCH } from "@/features/onboarding/data-residency";
import { gbdSource } from "@/infrastructure/gbd-source";
import {
  countIndexedDocuments,
  loadDisabledSources,
} from "@/features/onboarding/onboarding-store";
import { saveKnowledgeSourceChoice } from "@/features/onboarding/source-actions";
import { saveFeatureChoice } from "@/features/settings/feature-choice-action";
import { SettingsScreen } from "@/features/settings/settings-screen";
import { SETTING_DEFAULTS } from "@/features/settings/settings-view";
import { runnableSkills } from "@/features/skills/load-skills";
import { lockedScreen } from "@/features/vault/page-gate";
import { isPasskeyHost } from "@/features/vault/unlocker-handlers";
import { UnlockerSettings } from "@/features/vault/unlocker-settings";
import { myUnlockers } from "@/features/vault/vault-ports";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { gbdEnv, serverEnv, servicesSetUp } from "@/infrastructure/env";
import { loadFeatureChoices } from "@/infrastructure/feature-switch-store";
import { specialistsOffered } from "@/infrastructure/fetch-model-catalog";
import { genomeChatPermit, vcfVariantsChatPermit } from "@/infrastructure/genome-gate";
import { importedDataChatPermit } from "@/infrastructure/imported-data-gate";
import { isActiveAt } from "@/infrastructure/learning-consent";
import { listLearningConsentEntries } from "@/infrastructure/learning-consent-store";
import { loadLiveSources } from "@/infrastructure/live-source-store";

/**
 * Customize · Settings (#507): every keep and withhold choice on one page,
 * read from the stores each choice already had and saved through their own
 * audited actions. Someone without a saved choice sees the safe defaults.
 */
export default async function CustomizeSettingsPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const env = serverEnv();
  const mode = env.DATA_MODE;
  const actor = await resolveActorId();
  const userId = actor === null ? null : await findAppUserId(actor);
  const safe = SETTING_DEFAULTS[mode];
  const [off, disabledSources, liveSources, choices, consents, documents, imported] =
    await Promise.all([
      userId === null ? safe.twinNotesOff : notesOff(userId),
      userId === null ? safe.disabledSources : loadDisabledSources(userId),
      userId === null ? safe.liveSources : loadLiveSources(userId),
      userId === null ? safe.choices : loadFeatureChoices(userId),
      userId === null || mode !== "personal" ? [] : listLearningConsentEntries(userId),
      countIndexedDocuments(),
      gbdFiguresImported(),
    ]);
  const now = new Date();
  const gbd = gbdSource({
    imported,
    remoteConfigured: gbdEnv() !== null,
    dataMode: mode,
  });
  return (
    <>
      <SettingsScreen
        facts={{
          mode,
          localOnly: env.LOCAL_ONLY,
          appMode: env.TWINLLM_APP,
          signedIn: actor !== null,
          availability: sourceAvailability({
            dataMode: mode,
            guidelineDocuments: documents.guidelines,
            knowledgeDocuments: documents.knowledge,
            gbd,
            genomeChat: genomeChatPermit().ok,
            vcfChat: vcfVariantsChatPermit().ok,
            importedChat: importedDataChatPermit().ok,
          }),
          gbd,
          setUp: {
            ...servicesSetUp(),
            specialists: specialistsOffered(runnableSkills()),
          },
          activeConsents: consents.filter((consent) => isActiveAt(consent, now)).length,
          dataModeSentence: dataModeSentence(mode),
          howToSwitch: HOW_TO_SWITCH,
        }}
        initialState={{ choices, twinNotesOff: off, disabledSources, liveSources }}
        actions={{
          saveNotes: saveNotesLoading,
          saveSources: saveKnowledgeSourceChoice,
          saveLive: saveLiveSourceChoice,
          saveChoice: saveFeatureChoice,
        }}
      />
      {mode === "personal" && actor !== null ? (
        <UnlockerSettings
          unlockers={await myUnlockers()}
          addressWorks={isPasskeyHost((await headers()).get("host"))}
        />
      ) : null}
    </>
  );
}
