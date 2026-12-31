import "server-only";

import { specialistsSwitchedOff } from "@/features/agents/specialists-switch";
import { loadGenomeThread } from "@/features/chat/load-genome-thread";
import {
  markModelResponseFailed,
  markModelResponseRefused,
} from "@/features/chat/persist-model-response";
import { streamModelResponse } from "@/features/chat/stream-model-response";
import { loadWearableContext } from "@/features/chat/wearable-context";
import { getLatestGoogleHealthSummary } from "@/features/google-health/connection";
import { notesBeforeThread } from "@/features/memory/note-store";
import { loadChatDisabledSources } from "@/features/onboarding/onboarding-store";
import { getLatestOuraSummary } from "@/features/oura/connection";
import { findSkillFor, skillsSwitchedOff } from "@/features/skills/user-skill-store";
import { getLatestVitronicSummary } from "@/features/vitronic/connection";
import { getLatestWhoopSummary } from "@/features/whoop/connection";
import { database } from "@/infrastructure/database";
import { exoscalePersonalData, serverEnv } from "@/infrastructure/env";
import { chatModelIsLocal } from "@/infrastructure/genome-gate";
import { loadLiveSources } from "@/infrastructure/live-source-store";
import { append } from "@/packages/audit/append";

import { createAnswerStart } from "./answer-start";

/**
 * The real reads behind one answer's start (`answer-start.ts`), for
 * `POST /api/chat` and the scheduled run. Live public lookups are never
 * offered in local-only mode; twin notes come only from before the thread
 * began, and none when the person turned loading them off.
 *
 * Every port looks its function up when called, not once at load: a test
 * that replaces one of these modules is honoured even when another file
 * loaded this one first (#1023).
 */
export const startAnswer = createAnswerStart({
  settings: () => {
    const env = serverEnv();
    return {
      dataMode: env.DATA_MODE,
      provider: env.LLM_PROVIDER,
      exoscalePersonalData: exoscalePersonalData(env),
    };
  },
  chatIsLocal: (...args) => chatModelIsLocal(...args),
  loadGenomeThread: (...args) => loadGenomeThread(...args),
  loadWearables: (mode, appUserId, disabled) =>
    loadWearableContext(
      mode,
      appUserId,
      {
        oura: getLatestOuraSummary,
        whoop: getLatestWhoopSummary,
        googleHealth: getLatestGoogleHealthSummary,
        vitronic: getLatestVitronicSummary,
      },
      disabled,
    ),
  loadDisabledSources: (...args) => loadChatDisabledSources(...args),
  loadLiveSources: async (appUserId) =>
    serverEnv().LOCAL_ONLY ? [] : loadLiveSources(appUserId),
  appendAudit: (input) => append(database(), input),
  findSkill: (...args) => findSkillFor(...args),
  skillsSwitchedOff: (...args) => skillsSwitchedOff(...args),
  specialistsSwitchedOff: (...args) => specialistsSwitchedOff(...args),
  loadTwinNotes: (...args) => notesBeforeThread(...args),
  stream: (...args) => streamModelResponse(...args),
  markRefused: (...args) => markModelResponseRefused(...args),
  markFailed: (...args) => markModelResponseFailed(...args),
  logError: (message, name) => {
    console.error(`[chat] ${message}`, name);
  },
});
