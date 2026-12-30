import { redirect } from "next/navigation";

import { gbdFiguresImported } from "@/features/chat/gbd-local-tool-deps";
import { countDemoPeople } from "@/features/onboarding/demo-people";
import { connectGroups, sourceAvailability } from "@/features/onboarding/connect-rows";
import { gbdSource } from "@/infrastructure/gbd-source";
import { OnboardingFlow } from "@/features/onboarding/onboarding-flow";
import {
  demoAvailable,
  withAvailableChoice,
} from "@/features/onboarding/onboarding-steps";
import {
  countIndexedDocuments,
  loadOnboardingOrEmpty,
} from "@/features/onboarding/onboarding-store";
import { runnableSkills } from "@/features/skills/load-skills";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser, findAppUserId } from "@/infrastructure/current-user";
import {
  exoscalePersonalData,
  gbdEnv,
  isAppMode,
  isAuthDisabled,
  serverEnv,
  servicesSetUp,
} from "@/infrastructure/env";
import { specialistsOffered } from "@/infrastructure/fetch-model-catalog";
import { genomeChatPermit, vcfVariantsChatPermit } from "@/infrastructure/genome-gate";
import { importedDataChatPermit } from "@/infrastructure/imported-data-gate";
import { isLoopbackUrl } from "@/infrastructure/loopback";
import { DEFAULT_OLLAMA_BASE_URL } from "@/infrastructure/ollama-context";

import { loadConnectFacts } from "../../api/onboarding/connect-facts";
import { startStarterThread } from "./actions";
import { lockedScreen } from "@/features/vault/page-gate";

/**
 * First-run onboarding. The home page sends a person here until they
 * finish or skip it; the sidebar's Get started link opens it again later,
 * on the saved answers.
 */
export default async function StartPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const clerkId = await resolveActorId();
  if (!clerkId) redirect("/");

  const appUserId =
    (await findAppUserId(clerkId)) ??
    (isAuthDisabled() ? (await ensureAppUser(clerkId)).id : null);

  const env = serverEnv();
  const [stored, facts, documents, people, figuresImported] = await Promise.all([
    loadOnboardingOrEmpty(appUserId),
    loadConnectFacts(appUserId),
    countIndexedDocuments(),
    countDemoPeople(),
    gbdFiguresImported(),
  ]);
  const gbd = gbdSource({
    imported: figuresImported,
    remoteConfigured: gbdEnv() !== null,
    dataMode: env.DATA_MODE,
  });
  const demo = demoAvailable(people);

  return (
    <OnboardingFlow
      initialAnswers={withAvailableChoice(stored.answers, demo)}
      // A finished flow reopens at the start; an unfinished one where it was left.
      initialStep={stored.completed ? 0 : stored.step}
      connectGroups={connectGroups(facts, { appMode: isAppMode() })}
      sourceAvailability={sourceAvailability({
        dataMode: env.DATA_MODE,
        guidelineDocuments: documents.guidelines,
        knowledgeDocuments: documents.knowledge,
        gbd,
        genomeChat: genomeChatPermit().ok,
        vcfChat: vcfVariantsChatPermit().ok,
        importedChat: importedDataChatPermit().ok,
      })}
      setUp={{
        ...servicesSetUp(),
        specialists: specialistsOffered(runnableSkills()),
      }}
      residency={{
        localOnly: env.LOCAL_ONLY,
        provider: env.LLM_PROVIDER,
        dataMode: env.DATA_MODE,
        gbd,
        ollamaOnLoopback: isLoopbackUrl(env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL),
        exoscalePersonalData: exoscalePersonalData(env),
      }}
      demo={demo}
      appMode={isAppMode()}
      onStartThread={startStarterThread}
    />
  );
}
