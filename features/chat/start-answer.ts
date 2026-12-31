import { applyEffort, DEFAULT_EFFORT, effortEvent } from "@/infrastructure/chat-effort";
import {
  type DataMode,
  type ExoscalePersonalData,
  type LlmProvider,
  permitProviderForRequest,
  PROVIDER_NOT_PERMITTED_SENTENCE,
} from "@/infrastructure/data-mode-policy";
import { helpNeededIn } from "@/infrastructure/crisis-check";
import { HELP_SHOWN, helpSentence } from "@/infrastructure/crisis-help";
import { genomeThreadRefusedEvent } from "@/infrastructure/genome-thread-audit";
import {
  GENOME_THREAD_SENTENCE,
  historyShowsGenome,
  permitGenomeThreadTurn,
  requestsGenomeTools,
} from "@/infrastructure/genome-thread-policy";
import type { KnowledgeSourceId } from "@/infrastructure/knowledge-sources";
import type { LiveSourceId } from "@/infrastructure/live-sources";
import { type CatalogAgent, isNamedSpecialist } from "@/infrastructure/model-catalog";
import { personalDataSentEvent } from "@/infrastructure/personal-data-audit";
import { noteAuditEvent, notesForTurn, type TwinNote } from "@/infrastructure/twin-notes";
import {
  agentSkillUnavailable,
  permitSkillRequest,
  SKILL_NOT_OFFERED,
  skillNotOffered,
  skillsSwitchedOffRefusal,
  specialistsSwitchedOffRefusal,
  skillReadsWearables,
  skillRunEvent,
  type TurnSkill,
} from "@/infrastructure/skill-gate";
import { uiContextEvent } from "@/infrastructure/ui-context";
import {
  summarySources,
  wearableSourcesEvent,
} from "@/infrastructure/wearable-source-audit";
import type { AppendInput } from "@/packages/audit/append";

import { chatImagesEvent, checkChatImages } from "./chat-images";
import type { ChatRequest } from "./chat-request";
import type { RunningAnswer } from "./running-answers";
import type { StreamContext } from "./stream-model-response";
import { NO_WEARABLES, type WearableContext } from "./wearable-context";

/**
 * The provider check and model start for one chat request, as a factory so
 * the route only wires the real reads and tests pass fakes (no mock.module).
 *
 * A refused provider gets the typed 400 with the rule sentence. A personal
 * request sent to Exoscale under the consented pilot is written to the audit
 * chain (provider and model id, no content) before the model is called; if
 * that write fails, the model is not called.
 *
 * A turn sent with a skill (`/sleep`) runs only if the server offers that
 * skill and the active provider is one it lists. That refusal comes first,
 * with a sentence that names the skill; the data-mode policy still applies
 * after it. A skill that does not read wearable context runs with the linked
 * wearables withheld: they are not loaded, so the turn is not personal on
 * their account and the model never sees them (#480). The run is
 * written to the audit chain before the model is called, and the stream gets
 * the skill so tools, views and the system prompt follow it.
 *
 * Every refusal is also stored on the answer's row (`markRefused`) before the
 * 400 goes out, so a reload shows the refusal instead of asking again. Only
 * fixed sentences TwinLLM writes are stored: the skill gate's own, and for
 * the data-mode policy its person-facing sentence (the 400's `error` names
 * settings, which is for the operator).
 *
 * The genome gate never refuses a whole turn here: a turn it does not permit
 * runs without the genome tools (`genome-tool-deps.ts`). The genome rule per
 * thread does (#151): a thread where a genome tool ran, a history that shows
 * one, or a skill that asks for one runs only on a local chat model. Any other
 * model is refused after the skill refusals and before the data-mode policy,
 * so before any history is sent. The refusal is audited (provider and a hash
 * of the thread id); if that write fails the turn is still refused.
 *
 * A turn's UI context (#47) is written to the audit chain as `ui.context`
 * before the model is called, like a skill run; if that write fails, the
 * model is not called.
 *
 * An agent (`agent:<id>`, #218) runs on its base model with its skill when the
 * prompt names none; a `/skill` in the prompt wins. Its skill goes through
 * every check above, as if typed; a refusal of the agent's own skill names
 * the agent. The answer row stays keyed by `agent:<id>`;
 * the audit rows name the base model, which is what saw the data, and the
 * skill row names the agent too. An agent Auto picked (#219) runs exactly the
 * same way; its skill row adds `via: "auto"`.
 *
 * Twin notes (#43): after every check above, the person's notes saved before
 * this thread began are filtered to those whose data mode and permit allow
 * this turn's model (`notesForTurn`) and handed to the stream, which keeps as
 * many as the turn's prompt room allows and writes their ids to the audit
 * chain as `memory.notes.load` (note ids and a count) through `recordLoad`.
 * If that write fails, the model is not called. Without `loadTwinNotes`
 * (incognito) no note is read.
 *
 * Effort (#366): the request's effort, Balanced when it names none, is
 * applied to the model the turn calls (thinking only on Ollama and only for a
 * model that lists the capability) and written to the audit chain as
 * `chat.effort` after every check and before the model is called; if that
 * write fails, the model is not called. The stream gets the applied effort.
 *
 * Stop (#373): the chat route passes `stop` so `POST /api/chat/stop` can end
 * the answer. A scheduled run (#54) passes none, so it runs to its end.
 *
 * Help first: when a question in the conversation says that someone may be in
 * danger (`infrastructure/crisis-check.ts`), the answer is the fixed help text
 * and nothing else happens: no other rule, no audit row, no model. The page and
 * `startTurn` stop such a question earlier, before it is stored; this is the
 * last check before a chat model.
 *
 * Images: a question's attached images are checked next, before any other
 * rule (`checkChatImages`): only the last message may carry them, at most
 * four, each a PNG, JPEG or WebP by its first bytes and at most 5 MB, and
 * only when the chat model runs on this machine. A model that lists `vision`
 * (`canSee`) gets them: the `chat.images` audit row (count, and the digest of
 * each image's type, size and SHA-256, never the bytes) is written after every
 * other check and before the model is called; if that write fails, the model
 * is not called. Any other model gets the words only.
 */

export type ChatProviderSettings = Readonly<{
  dataMode: DataMode;
  provider: LlmProvider;
  exoscalePersonalData: ExoscalePersonalData;
}>;

/** Whether a turn's thread already used a genome tool (`load-genome-thread.ts`). */
export type GenomeThread = Readonly<{ threadId: string; usedGenome: boolean }>;

export type StartAnswerDeps = Readonly<{
  settings: () => ChatProviderSettings;
  /** True when the chat model runs on this machine (Ollama on loopback). */
  chatIsLocal: () => boolean;
  loadGenomeThread: (turnId: string) => Promise<GenomeThread>;
  loadWearables: (
    mode: DataMode,
    appUserId: string,
    disabled: readonly KnowledgeSourceId[],
  ) => Promise<WearableContext>;
  loadDisabledSources: (appUserId: string) => Promise<readonly KnowledgeSourceId[]>;
  /**
   * The live public lookups (#6) this person switched on. Left out, none:
   * an incognito chat never passes it, and the chat route returns none in
   * local-only mode.
   */
  loadLiveSources?: (appUserId: string) => Promise<readonly LiveSourceId[]>;
  appendAudit: (input: AppendInput) => Promise<unknown>;
  /** A runnable skill by name, shipped or the person's own (#174), or null. */
  findSkill: (name: string, appUserId: string) => Promise<TurnSkill | null>;
  /**
   * True when the person switched skills off, or the switch cannot be read (#1262). Asked only for a skill
   * the request names; a specialist's own skill is not theirs to switch here.
   */
  skillsSwitchedOff: (appUserId: string) => Promise<boolean>;
  /** True when the person switched the named specialists off (#1262). Never asked for General. */
  specialistsSwitchedOff: (appUserId: string) => Promise<boolean>;
  /**
   * The person's twin notes saved before this turn's thread began, or none
   * when they turned loading off (#43). Left out, no note is loaded.
   */
  loadTwinNotes?: (appUserId: string, turnId: string) => Promise<readonly TwinNote[]>;
  stream: (call: ChatRequest, context: StreamContext) => Promise<Response>;
  /** Stores the refusal sentence on the turn's row for this model. */
  markRefused: (
    target: Readonly<{ turnId: string; modelId: string; sentence: string }>,
  ) => Promise<void>;
}>;

/**
 * What the called model can do: `canThink` when Ollama lists `thinking`,
 * `noTools` when it lists capabilities without `tools`, `canSee` when it
 * lists `vision`.
 */
export type AnswerModel = Readonly<{
  canThink: boolean;
  noTools?: boolean;
  canSee?: boolean;
}>;

type Refusal = Readonly<{ code: string; error: string }>;

export const createStartAnswer =
  (deps: StartAnswerDeps) =>
  async (
    actorId: string,
    appUserId: string,
    call: ChatRequest,
    agent: CatalogAgent | null = null,
    model: AnswerModel = { canThink: false },
    stop: RunningAnswer | null = null,
  ): Promise<Response> => {
    const refuse = async (
      refusal: Refusal,
      sentence: string = refusal.error,
    ): Promise<Response> => {
      await deps.markRefused({ turnId: call.turnId, modelId: call.modelId, sentence });
      return Response.json({ code: refusal.code, error: refusal.error }, { status: 400 });
    };

    const help = helpNeededIn(
      call.messages.flatMap((message) =>
        message.role === "user" ? [message.content] : [],
      ),
    );
    if (help !== null) {
      const refusal = { code: HELP_SHOWN, error: helpSentence(help) };
      // Help is shown even when the answer's row cannot be written.
      return refuse(refusal).catch((error: unknown) => {
        console.error(
          "[chat] could not mark the help answer",
          error instanceof Error ? error.name : "unknown",
        );
        return Response.json(refusal, { status: 400 });
      });
    }

    const imageCheck = checkChatImages(call.messages, {
      chatIsLocal: deps.chatIsLocal(),
    });
    if (!imageCheck.ok) return refuse(imageCheck.refusal);

    if (call.skill !== undefined && (await deps.skillsSwitchedOff(appUserId))) {
      return refuse(skillsSwitchedOffRefusal(call.skill));
    }
    if (
      agent !== null &&
      isNamedSpecialist(agent) &&
      (await deps.specialistsSwitchedOff(appUserId))
    ) {
      return refuse(specialistsSwitchedOffRefusal(agent.name));
    }

    const settings = deps.settings();
    const agentSkill = call.skill === undefined ? (agent?.skill ?? null) : null;
    const skillName = call.skill ?? agentSkill;
    const skill = skillName === null ? null : await deps.findSkill(skillName, appUserId);
    if (skillName !== null && skill === null) {
      return refuse(
        agentSkill !== null && agent !== null
          ? agentSkillUnavailable(
              agent.name,
              { name: agentSkill, providers: null },
              SKILL_NOT_OFFERED,
            )
          : skillNotOffered(skillName),
      );
    }
    const modelId = agent?.baseModelId ?? call.modelId;
    const thread = await deps.loadGenomeThread(call.turnId);
    const genomeThread =
      thread.usedGenome ||
      historyShowsGenome(call.messages) ||
      (skill !== null && requestsGenomeTools(skill.tools));
    // Read once, for the wearable summaries and the turn's tools alike.
    const disabledSources = await deps.loadDisabledSources(appUserId);
    const wearables = skillReadsWearables(skill)
      ? await deps.loadWearables(settings.dataMode, appUserId, disabledSources)
      : NO_WEARABLES;
    const request = {
      mode: settings.dataMode,
      provider: settings.provider,
      hasWearableNarrative: Object.values(wearables).some((summary) => summary !== null),
      exoscalePersonalData: settings.exoscalePersonalData,
    };
    if (skill !== null) {
      const skillPermit = permitSkillRequest(skill, { provider: request.provider });
      if (!skillPermit.ok) {
        return refuse(
          agentSkill !== null &&
            agent !== null &&
            skillPermit.code === "provider-not-allowed-by-skill"
            ? agentSkillUnavailable(agent.name, skill, skillPermit.code)
            : skillPermit,
        );
      }
    }
    const genomePermit = permitGenomeThreadTurn({
      genomeThread,
      chatIsLocal: deps.chatIsLocal(),
    });
    if (!genomePermit.ok) {
      await deps
        .appendAudit(
          genomeThreadRefusedEvent({
            actor: actorId,
            sessionId: call.turnId,
            threadId: thread.threadId,
            provider: request.provider,
          }),
        )
        .catch((error: unknown) => {
          console.error(
            "[chat] could not audit the genome thread refusal",
            error instanceof Error ? error.name : "unknown",
          );
        });
      return refuse(genomePermit, GENOME_THREAD_SENTENCE);
    }
    const permit = permitProviderForRequest(request);
    if (!permit.ok) return refuse(permit, PROVIDER_NOT_PERMITTED_SENTENCE);

    const event = personalDataSentEvent(request, {
      actor: actorId,
      sessionId: call.turnId,
      modelId,
    });
    if (event !== null) await deps.appendAudit(event);
    const { sourceDecisions, ...summaries } = wearables;
    const sourcesEvent = wearableSourcesEvent({
      actor: actorId,
      sessionId: call.turnId,
      sources: summarySources({
        oura: summaries.ouraSummary,
        whoop: summaries.whoopSummary,
        googleHealth: summaries.googleHealthSummary,
        vitronic: summaries.vitronicSummary,
      }),
      decisions: sourceDecisions ?? [],
    });
    if (sourcesEvent !== null) await deps.appendAudit(sourcesEvent);
    if (skill !== null) {
      await deps.appendAudit(
        skillRunEvent(skill, {
          actor: actorId,
          sessionId: call.turnId,
          modelId,
          provider: request.provider,
          ...(agentSkill === null || agent === null
            ? {}
            : {
                agent: agent.id,
                ...(agent.via === undefined ? {} : { via: agent.via }),
              }),
        }),
      );
    }

    if (call.uiContext !== undefined) {
      await deps.appendAudit(
        uiContextEvent(call.uiContext, {
          actor: actorId,
          sessionId: call.turnId,
          modelId,
        }),
      );
    }

    const effort = applyEffort(call.effort ?? DEFAULT_EFFORT, {
      ollama: settings.provider === "ollama",
      canThink: model.canThink,
    });
    await deps.appendAudit(
      effortEvent(effort, { actor: actorId, sessionId: call.turnId, modelId }),
    );

    const images = model.canSee === true ? imageCheck.images : [];
    if (images.length > 0) {
      await deps.appendAudit(
        chatImagesEvent(images, { actor: actorId, sessionId: call.turnId, modelId }),
      );
    }

    const notes =
      deps.loadTwinNotes === undefined
        ? null
        : notesForTurn(await deps.loadTwinNotes(appUserId, call.turnId), {
            mode: settings.dataMode,
            provider: settings.provider,
            exoscalePersonalData: settings.exoscalePersonalData,
            chatIsLocal: deps.chatIsLocal(),
          });
    const twinNotes =
      notes === null || notes.length === 0
        ? null
        : {
            notes,
            recordLoad: async (ids: readonly string[]) => {
              await deps.appendAudit(
                noteAuditEvent("load", {
                  actor: actorId,
                  sessionId: call.turnId,
                  ids: { noteIds: ids },
                  rowCount: ids.length,
                }),
              );
            },
          };

    return deps.stream(call, {
      clerkId: actorId,
      threadId: thread.threadId,
      genomeThread,
      disabledSources,
      ...(deps.loadLiveSources === undefined
        ? {}
        : { liveSources: await deps.loadLiveSources(appUserId) }),
      ...(skill === null ? {} : { skill }),
      ...(agent === null ? {} : { agent }),
      ...(twinNotes === null ? {} : { twinNotes }),
      ...(stop === null ? {} : { stop }),
      effort,
      ...(model.noTools === true ? { noTools: true } : {}),
      ...(images.length === 0
        ? {}
        : {
            images: images.map(({ mediaType, data }) => ({ mediaType, data })),
          }),
      ...summaries,
    });
  };
