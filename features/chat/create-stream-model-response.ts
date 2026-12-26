import type { LanguageModel } from "ai";

import type { AppliedEffort } from "@/infrastructure/chat-effort";
import type { ChatImage } from "@/infrastructure/chat-images";
import type { DataMode, LlmProvider } from "@/infrastructure/data-mode-policy";
import type { GoogleHealthSummary } from "@/infrastructure/google-health-types";
import type { KnowledgeSourceId } from "@/infrastructure/knowledge-sources";
import type { LiveSourceId } from "@/infrastructure/live-sources";
import type { CatalogAgent } from "@/infrastructure/model-catalog";
import {
  type ChatUIMessage,
  createResponseTimer,
  type ModelResponseMetrics,
} from "@/infrastructure/model-response-metrics";
import type { OuraSummary } from "@/infrastructure/oura-types";
import type { TurnSkill } from "@/infrastructure/skill-gate";
import { splitThinking } from "@/infrastructure/think-block";
import type { TwinNote } from "@/infrastructure/twin-notes";
import type { VitronicSummary } from "@/infrastructure/vitronic-types";
import type { WhoopSummary } from "@/infrastructure/whoop-types";
import {
  isGenomeIdsBlocked,
  type ModelDisclosure,
  type UnrecordedModelCall,
} from "@/infrastructure/disclosure-ledger";
import {
  isTimeoutError,
  MODEL_TIMED_OUT_SENTENCE,
} from "@/infrastructure/first-byte-timeout-fetch";
import { GENOME_IDS_BLOCKED_SENTENCE } from "@/infrastructure/free-text-check";
import { chatStopEvent } from "@/infrastructure/chat-stop";
import type { AppendInput } from "@/packages/audit/append";
import type { GbdEstimatePorts } from "@/packages/query-tools/gbd-estimate";
import type { ImportedToolDeps } from "@/packages/query-tools/imported-tools";
import type { GenomeVariantsDeps } from "@/packages/query-tools/imported-variants";
import type { QueryToolPorts } from "@/packages/query-tools/ports";
import type { SessionScope } from "@/packages/query-tools/scope";

import { chatDisclosure, numberReviewDisclosure } from "./chat-disclosure";
import type { ChatRequest } from "./chat-request";
import { createTurnTools } from "./chat-tools";
import { finishModelResponse } from "./finish-model-response";
import type { GenerationFacts } from "./generation-analytics";
import { guardGenomeHistory } from "./genome-history-guard";
import type { GenomeToolDeps } from "./genome-tools";
import { errorNameOf, modelFailureLog } from "./model-failure-log";
import type { ResponseDocumentV1, ResponseToolCall } from "./response/document-v1";
import { chatResponseMetadata } from "./response-document";
import { runNumberReview } from "./run-number-review";
import { runTwinTurn } from "./run-twin-turn";
import type { RunningAnswer } from "./running-answers";
import { type ThreadView, withoutWearableViews } from "./thread-views";
import { fitTwinNotes } from "./twin-notes-room";
import { twinUIMessageResponse } from "./twin-ui-stream";
import { wearableReadingsOff } from "./wearable-context";
import type {
  ModelResponseCompleteParams,
  ModelResponseStoppedParams,
} from "./write-model-response-complete";

/**
 * One model's answer, streamed to the browser, with where it is kept and who
 * hears about it passed in as ports. A saved chat (`stream-model-response.ts`)
 * binds the database rows and analytics; an incognito chat
 * (`incognito-answer.ts`) binds ports that keep and report nothing. The model
 * call, tools, data-mode policy, skill rules and genome history guard are the
 * same code for both, so the two cannot drift apart.
 *
 * `runTwinTurn` (shared with the eval harness) owns the model call itself:
 * prompt, tools, step limit, parsing and the response document. This module
 * wraps it with the browser stream, the answer store and analytics.
 *
 * The final metadata (metrics plus response document) is sent only after the
 * document has been built from this turn's audit rows, so the browser never
 * sees a document from a half-read audit. Until then the UI stream holds its
 * finish chunk and keeps the connection alive with heartbeats. If the browser
 * leaves, the turn still finishes and is stored (when the store keeps it), so a
 * reload shows it.
 *
 * Stop (#373) is the one way a turn ends early, and only `POST /api/chat/stop`
 * fires it (`running-answers.ts`). What the model had written is stored as
 * STOPPED with what it read so far, and the stop goes on the audit chain. A
 * caller that passes no `stop`, such as a scheduled run (#54), cannot be stopped.
 */

export type StreamContext = Readonly<{
  clerkId: string;
  /** The saved thread, for the disclosure ledger (#140); null for an incognito chat. */
  threadId?: string | null;
  /**
   * The thread used a genome tool, the history shows one, or the turn asks
   * for one (`start-answer`). Required, so no caller can forget to decide.
   */
  genomeThread: boolean;
  ouraSummary: OuraSummary | null;
  whoopSummary: WhoopSummary | null;
  googleHealthSummary: GoogleHealthSummary | null;
  vitronicSummary: VitronicSummary | null;
  /** Knowledge sources this user turned off at /start; their tools are left out. */
  disabledSources?: readonly KnowledgeSourceId[];
  /**
   * Live public lookups (#6) this user switched on. Left out, none: an
   * incognito chat and local-only mode never set it.
   */
  liveSources?: readonly LiveSourceId[];
  /** The skill this turn runs under, already permitted by `start-answer`. */
  skill?: TurnSkill | null;
  /**
   * Set when the answer's model id is an agent (`agent:<id>`): the model
   * called is its base model, and its role line joins the system prompt.
   */
  agent?: CatalogAgent | null;
  /**
   * The twin notes this turn may carry (#43), already filtered by data mode
   * and permit by `start-answer`. Incognito chats never set it.
   */
  twinNotes?: TwinNotesOffer | null;
  /**
   * The effort this answer runs at (#366), already applied to its model and
   * audited by `start-answer`. Left out, Balanced as before.
   */
  effort?: AppliedEffort | null;
  /**
   * The called model cannot use tools (Ollama lists no `tools` for it): the
   * turn runs with none, so the model answers from what it knows and the
   * answer counts as one that looked nothing up.
   */
  noTools?: boolean;
  /**
   * The question's images, already checked and audited by `start-answer`;
   * set only for a local model that lists `vision`. Left out, the model gets
   * the words only.
   */
  images?: readonly ChatImage[];
  /** Set on an answer `POST /api/chat/stop` can end (#373). */
  stop?: RunningAnswer;
}>;

/**
 * Notes a turn may carry and how their load is audited. The turn keeps as
 * many as its prompt room allows (`fitTwinNotes`) and records those ids
 * before the model is called; if that write fails, the model is not called.
 */
export type TwinNotesOffer = Readonly<{
  notes: readonly TwinNote[];
  recordLoad: (ids: readonly string[]) => Promise<void>;
}>;

type RowTarget = Readonly<{ turnId: string; modelId: string }>;

/** Where an answer is kept. Every write is keyed by the turn id and model. */
export type AnswerStore = Readonly<{
  writeComplete: (params: ModelResponseCompleteParams) => Promise<unknown>;
  writeStopped: (params: ModelResponseStoppedParams) => Promise<unknown>;
  writeFailed: (target: RowTarget) => Promise<unknown>;
  markRefused: (target: RowTarget & Readonly<{ sentence: string }>) => Promise<void>;
  /** The views the turn's thread already showed, for `list_views` and `open_view`. */
  loadViews: (turnId: string) => Promise<readonly ThreadView[]>;
}>;

export type AnsweredFacts = Readonly<{
  clerkId: string;
  turnId: string;
  modelId: string;
  status: "COMPLETE" | "FAILED";
}>;

/** Who hears that an answer finished. Neither port ever gets prompt or answer text. */
export type AnswerAnalytics = Readonly<{
  answered: (facts: AnsweredFacts) => void;
  generation: (facts: GenerationFacts) => Promise<void>;
}>;

export type StreamModelResponseDeps = Readonly<{
  settings: () => Readonly<{ dataMode: DataMode; provider: LlmProvider }>;
  /** True when the chat model runs on this machine (Ollama on loopback). */
  chatIsLocal: () => boolean;
  /**
   * The model, sending through the disclosure ledger (#140): `disclosure`
   * says what the turn's requests carry, `typed` what the person typed (#346).
   */
  resolveModel: (
    modelId: string,
    options: Readonly<{
      hasWearableNarrative: boolean;
      disclosure: ModelDisclosure | UnrecordedModelCall;
      typed?: readonly string[];
    }>,
  ) => LanguageModel;
  /** Genome tool ports, or undefined when the genome policy does not allow them. */
  genomeTools: (scope: SessionScope) => GenomeToolDeps | undefined;
  /** `genome_variants` ports, or undefined when the VCF permit does not allow them (#330) or no VCF is imported (#399). */
  variantTools: (scope: SessionScope) => Promise<GenomeVariantsDeps | undefined>;
  /** The imported-data tools' ports, or undefined when the policy refuses this turn. */
  importedTools: (scope: SessionScope) => ImportedToolDeps | undefined;
  /**
   * The local GBD store's ports when estimates are imported (#387), read once
   * per answer. Left out, or resolving to undefined, no `gbd_estimate`.
   */
  gbdLocal?: () => Promise<GbdEstimatePorts | undefined>;
  /** Audit rows of the turn's session, read once the model has finished. */
  loadAudit: (sessionId: string) => Promise<readonly ResponseToolCall[]>;
  store: AnswerStore;
  analytics: AnswerAnalytics;
  /** Query tool ports; left out, the tools use the warehouse. Tests pass fakes. */
  query?: QueryToolPorts;
  /** Writes the `chat.stop` audit row. Left out, none: an incognito chat is not stopped here. */
  appendAudit?: (input: AppendInput) => Promise<unknown>;
  /** An incognito chat: no live lookup is offered or sent, whatever the context says. */
  incognito?: boolean;
}>;

type Outcome = Readonly<{ metrics: ModelResponseMetrics; document: ResponseDocumentV1 }>;

/** A promise settled from outside, at most once; later calls are ignored. */
const settleOnce = <T>() => {
  const box: { resolve: (value: T) => void } = { resolve: () => undefined };
  const promise = new Promise<T>((resolve) => {
    box.resolve = resolve;
  });
  return { promise, settle: (value: T) => box.resolve(value) };
};

const USER_FACING_FAILURE =
  "This model didn't come back. You can try it again, the others aren't affected.";

export const createStreamModelResponse =
  (deps: StreamModelResponseDeps) =>
  async (request: ChatRequest, context: StreamContext): Promise<Response> => {
    const { modelId, turnId, messages } = request;
    const { clerkId } = context;
    const held = await guardGenomeHistory(
      { chatIsLocal: deps.chatIsLocal, markRefused: deps.store.markRefused },
      request,
      context.genomeThread,
    );
    if (held !== null) return held;

    const settings = deps.settings();
    const timer = createResponseTimer(modelId);
    const outcome = settleOnce<Outcome | null>();
    void outcome.promise.then(() => context.stop?.release());

    const sources = {
      oura: context.ouraSummary !== null,
      whoop: context.whoopSummary !== null,
      googleHealth: context.googleHealthSummary !== null,
      vitronic: context.vitronicSummary !== null,
    };
    const hasWearableNarrative = Object.values(sources).some(Boolean);
    const turnWearables = {
      oura: context.ouraSummary,
      whoop: context.whoopSummary,
      googleHealth: context.googleHealthSummary,
      vitronic: context.vitronicSummary,
    };

    const skill = context.skill ?? null;
    const scope = { actor: clerkId, sessionId: turnId, mode: settings.dataMode };
    const genome = deps.genomeTools(scope);
    const variants = await deps.variantTools(scope);
    const gbdLocal = deps.gbdLocal === undefined ? undefined : await deps.gbdLocal();
    const offered = createTurnTools(
      scope,
      {
        query: deps.query,
        hasWearableNarrative,
        wearables: turnWearables,
        disabledSources: context.disabledSources,
        loadViews: wearableReadingsOff(context.disabledSources ?? [])
          ? async (sessionId) =>
              withoutWearableViews(await deps.store.loadViews(sessionId))
          : deps.store.loadViews,
        genome,
        variants,
        imported: deps.importedTools(scope),
        gbdLocal,
        agent: context.agent?.id ?? null,
        live: {
          enabled: context.liveSources ?? [],
          incognito: deps.incognito ?? false,
          genomeInTurn: genome !== undefined || variants !== undefined,
        },
      },
      skill,
    );
    const { tools, offeredTools } =
      context.noTools === true ? { tools: {}, offeredTools: new Set<string>() } : offered;

    const promptDeps = {
      tools,
      offeredTools,
      mode: settings.dataMode,
      skill,
      uiContext: request.uiContext ?? null,
      agent: context.agent ?? null,
    };
    const offer = context.twinNotes ?? null;
    const notes =
      offer === null ? null : await fitTwinNotes(promptDeps, turnWearables, offer.notes);
    if (offer !== null && notes !== null && notes.ids.length > 0) {
      await offer.recordLoad(notes.ids);
    }

    const logStep = (step: string) => (error: unknown) =>
      console.error(`[chat] ${modelId} ${step}`, errorNameOf(error));

    const calledModelId = context.agent?.baseModelId ?? modelId;
    const disclosure = chatDisclosure({
      actor: clerkId,
      turnId,
      threadId: context.threadId ?? null,
      mode: settings.dataMode,
      messageCount: messages.length,
      imageCount: context.images?.length ?? 0,
      wearables: turnWearables,
      noteIds: notes?.ids ?? [],
      hasTools: Object.keys(tools).length > 0,
    });
    // What the person typed: the free text check does not count a stored value they typed (#346).
    const typed = messages.flatMap((message) =>
      message.role === "user" ? [message.content] : [],
    );
    const effort = context.effort ?? null;
    const reviewing = settleOnce<boolean>();

    const turn = runTwinTurn(
      {
        model: deps.resolveModel(calledModelId, {
          hasWearableNarrative,
          disclosure,
          typed,
        }),
        ...promptDeps,
        twinNotes: notes?.text ?? null,
        loadAudit: deps.loadAudit,
        effort,
      },
      {
        turnId,
        // A Compare or Specialists turn runs one of these per answer (#856).
        answerId: modelId,
        messages,
        ...(context.images === undefined ? {} : { images: context.images }),
        wearables: turnWearables,
        abortSignal: context.stop?.signal,
      },
      {
        onFirstToken: () => timer.markFirstToken(),
        onFinish: async ({ text, usage, parsed, toolResults, buildDocument }) => {
          try {
            const metrics = timer.read(usage);
            const finished = await finishModelResponse({
              // At Ultra the number check runs on the finished answer and joins
              // its document; below Ultra the document is built as it was.
              buildDocument: async () => {
                const document = await buildDocument();
                if (effort?.review !== true) return document;
                reviewing.settle(true);
                const review = await runNumberReview(
                  deps.resolveModel(calledModelId, {
                    hasWearableNarrative,
                    disclosure: numberReviewDisclosure(disclosure),
                    // The answer it checks may repeat the person's question (#414).
                    typed,
                  }),
                  splitThinking(text).text,
                  toolResults,
                  context.stop?.signal,
                );
                return { ...document, number_review: review };
              },
              writeComplete: async (document) => {
                await deps.store.writeComplete({
                  turnId,
                  modelId,
                  text,
                  metrics,
                  reasoningText: parsed.reasoningText,
                  attribution: parsed.attribution,
                  document,
                  toolResults,
                });
              },
              writeFailed: async () => {
                await deps.store.writeFailed({ turnId, modelId });
              },
              logError: (message, name) =>
                console.error(`[chat] ${modelId} ${message}`, name),
            });
            // Ends the browser stream; metadata goes out only with a document.
            outcome.settle(
              finished.document === null
                ? null
                : { metrics, document: finished.document },
            );
            deps.analytics.answered({
              clerkId,
              turnId,
              modelId,
              status: finished.status,
            });
            await deps.analytics
              .generation({
                mode: settings.dataMode,
                distinctId: clerkId,
                provider: settings.provider,
                modelId,
                turnId,
                metrics,
                attributionCount: parsed.attribution.length,
                hallucinatedKeyCount: parsed.hallucinatedKeys.length,
                contextSources: sources,
              })
              .catch(logStep("analytics capture failed"));
          } finally {
            // Only matters when something above threw: the stream must still end.
            reviewing.settle(false);
            outcome.settle(null);
          }
        },
        onError: async (error) => {
          if (isGenomeIdsBlocked(error)) {
            // Not sent (#356): the row keeps the refusal, as a reload shows it.
            console.error(`[chat] model ${modelId} request blocked: genome identifiers`);
            await deps.store
              .markRefused({ turnId, modelId, sentence: GENOME_IDS_BLOCKED_SENTENCE })
              .catch(logStep("could not store the refusal"));
          } else {
            console.error(`[chat] model ${modelId} failed`, modelFailureLog(error));
            await deps.store
              .writeFailed({ turnId, modelId })
              .catch(logStep("could not record the answer as failed"));
          }
          deps.analytics.answered({ clerkId, turnId, modelId, status: "FAILED" });
          reviewing.settle(false);
          outcome.settle(null);
        },
        onAbort: async ({ text, parsed, toolResults, buildDocument }) => {
          try {
            const document = await buildDocument().catch((error: unknown) => {
              logStep("could not build the stopped answer's document")(error);
              return null;
            });
            await deps.store
              .writeStopped({
                turnId,
                modelId,
                text,
                reasoningText: parsed.reasoningText,
                attribution: parsed.attribution,
                document,
                toolResults,
              })
              .catch(async (error: unknown) => {
                logStep("could not store the stopped answer")(error);
                await deps.store
                  .writeFailed({ turnId, modelId })
                  .catch(logStep("could not record the answer as failed"));
              });
            // The answer the person stopped is theirs either way: a failed
            // audit write is logged and does not take the row with it.
            await deps
              .appendAudit?.(
                chatStopEvent({
                  actor: clerkId,
                  sessionId: turnId,
                  modelId: calledModelId,
                }),
              )
              .catch(logStep("could not audit the stop"));
          } finally {
            // The stream must end whatever happened above.
            reviewing.settle(false);
            outcome.settle(null);
          }
        },
      },
    );

    // Fixed sentences only; a blocked send (#356) and a model out of time say why.
    const failureText = (error: unknown): string =>
      isGenomeIdsBlocked(error)
        ? GENOME_IDS_BLOCKED_SENTENCE
        : isTimeoutError(error)
          ? MODEL_TIMED_OUT_SENTENCE
          : USER_FACING_FAILURE;

    return twinUIMessageResponse({
      modelStream: turn.toUIMessageStream<ChatUIMessage>({
        sendFinish: false,
        onError: failureText,
      }),
      finished: outcome.promise.then((done) =>
        done === null ? null : chatResponseMetadata(done.metrics, done.document),
      ),
      reviewing: reviewing.promise,
      onError: failureText,
    });
  };
