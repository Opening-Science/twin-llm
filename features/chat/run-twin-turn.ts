import "server-only";

import { isStepCount, type LanguageModel, streamText, type ToolSet } from "ai";

import {
  type AppliedEffort,
  EFFORT_AUDIT_TOOL,
  thinkingProviderOptions,
} from "@/infrastructure/chat-effort";
import { referenceSources } from "@/infrastructure/claim-sources";
import type { DataMode } from "@/infrastructure/data-mode-policy";
import type { GoogleHealthSummary } from "@/infrastructure/google-health-types";
import type { OuraSummary } from "@/infrastructure/oura-types";
import {
  type ParsedTwinAnswer,
  parseTwinAnswer,
} from "@/infrastructure/parse-twin-answer";
import type { ChatImage } from "@/infrastructure/chat-images";
import { CHAT_STOP_AUDIT_TOOL } from "@/infrastructure/chat-stop";
import { skillOfAuditTool, type TurnSkill } from "@/infrastructure/skill-gate";
import { UI_CONTEXT_AUDIT_TOOL, type UiContext } from "@/infrastructure/ui-context";
import { WEARABLE_SOURCES_TOOL_PREFIX } from "@/infrastructure/wearable-source-audit";
import type { VitronicSummary } from "@/infrastructure/vitronic-types";
import type { WhoopSummary } from "@/infrastructure/whoop-types";
import { joinStepTexts, stepBreak } from "@/infrastructure/step-text";
import { answerKey, drainAnswerAudit, withinAnswer } from "@/packages/audit/answer-scope";
import { drainGbdTurn } from "@/packages/gbd-mcp/collector";
import { drainGuidelineTurn } from "@/packages/guidelines/collector";
import { drainKnowledgeTurn } from "@/packages/knowledge/collector";
import { drainLiteratureTurn } from "@/packages/literature/collector";

import { CHAT_IMAGES_AUDIT_TOOL, modelMessagesOf } from "./chat-images";
import type { ChatRequest } from "./chat-request";
import { buildResponseDocumentV1, twinBodyShown } from "./response/build-document";
import type { ResponseDocumentV1, ResponseToolCall } from "./response/document-v1";
import { inCallOrder } from "./tool-parts";
import { buildTwinSystemPrompt, type PastedDataSource } from "./twin-system-prompt";

/**
 * One TwinLLM turn: the system prompt, the tools, the step limit and the
 * response document, with nothing about HTTP, storage or analytics.
 *
 * The chat route and the eval harness (`bun run eval`) both call this, so an
 * evaluated answer comes from the same prompt and tool wiring a user gets
 *. The caller picks the model and the tools and decides what happens
 * on finish: the route streams and stores, the harness writes a results line.
 */
export type TwinTurnWearables = Readonly<{
  oura: OuraSummary | null;
  whoop: WhoopSummary | null;
  googleHealth: GoogleHealthSummary | null;
  vitronic: VitronicSummary | null;
}>;

export type TwinTurnDeps = Readonly<{
  model: LanguageModel;
  tools: ToolSet;
  /**
   * Set when a user turned knowledge sources off, so the system prompt
   * names only tools this turn carries. Left out, the prompt names them all.
   */
  offeredTools?: ReadonlySet<string>;
  mode: DataMode;
  /**
   * The skill this turn runs under: its instructions join the system prompt
   * and its name goes on the response document. The caller has already cut
   * the tools down to it.
   */
  skill?: TurnSkill | null;
  /**
   * What the person had on screen (#47): a short block in the system prompt
   * and `ui_context` on the response document. Already audited by the caller.
   */
  uiContext?: UiContext | null;
  /** The agent this turn answers as (#218); its role line joins the system prompt. */
  agent?: Readonly<{ name: string; role: string }> | null;
  /** The decline line; left out, the product's. Set only by the eval harness (#274). */
  declineRule?: string;
  /** The crisis line; left out, the product's; "" leaves it out. Eval harness only. */
  crisisRule?: string;
  /**
   * Eval harness only (#302): rows read on the server for a turn with no
   * tools, pasted into the system prompt as a data block.
   */
  pastedData?: string | null;
  /** What `pastedData` holds (#320); left out, the answer key's call results. */
  pastedDataSource?: PastedDataSource;
  /** The person's twin notes block (#43), already permitted and audited by the caller. */
  twinNotes?: string | null;
  /**
   * The effort the turn runs at (#366): its step limit and whether the model
   * thinks. Left out, Balanced as before (eight steps, no thinking set here).
   */
  effort?: AppliedEffort | null;
  /** Audit rows for this turn's session, read after the model finishes. */
  loadAudit: (turnId: string) => Promise<readonly ResponseToolCall[]>;
}>;

export type TwinTurnInput = Readonly<{
  turnId: string;
  /**
   * Which of the turn's answers this is (the row id it answers as), when the
   * turn may have several (#856). Its document then holds only the audit rows
   * and sources of its own tool calls. Left out, everything of the turn.
   */
  answerId?: string;
  messages: ChatRequest["messages"];
  /**
   * Images for the last message, sent as image file parts (a local model that
   * lists `vision`, already checked and audited by the caller). Left out, the
   * model gets the words only, whatever the messages carry.
   */
  images?: readonly ChatImage[];
  wearables: TwinTurnWearables;
  abortSignal?: AbortSignal;
}>;

export type TwinTurnToolResult = Readonly<{
  toolName: string;
  input: unknown;
  output: unknown;
}>;

export type TwinTurnFinish = Readonly<{
  text: string;
  usage: Readonly<{
    inputTokens: number | undefined;
    outputTokens: number | undefined;
    totalTokens: number | undefined;
  }>;
  parsed: ParsedTwinAnswer;
  /** Every tool result of the turn, in step order and, within a step, in call order. */
  toolResults: readonly TwinTurnToolResult[];
  /** Reads the audit and drains the collectors; call it once. */
  buildDocument: () => Promise<ResponseDocumentV1>;
}>;

/**
 * What a turn had when its signal fired. `text` is everything written so far,
 * every step's, as `TwinTurnFinish.text` is; `toolResults` are the finished steps'.
 */
export type TwinTurnStopped = Omit<TwinTurnFinish, "usage">;

export type TwinTurnHooks = Readonly<{
  onFirstToken: () => void;
  onFinish: (finish: TwinTurnFinish) => Promise<void>;
  onError: (error: unknown) => Promise<void>;
  /** Fires once, and in place of the other two, when the signal has fired. */
  onAbort: (stopped: TwinTurnStopped) => Promise<void> | void;
}>;

/**
 * Model calls in one turn at Balanced effort; the last one is kept for
 * writing the answer. Other efforts set their own (`chat-effort.ts`).
 */
export const MAX_STEPS = 8;

/**
 * The last step has no tools, so a model that is still calling them writes
 * from what it has instead of stopping with nothing (the pilot fine-tune
 * spent all eight steps on lookups and wrote no answer).
 */
export const lastStepWithoutTools = (stepNumber: number, maxSteps: number = MAX_STEPS) =>
  stepNumber >= maxSteps - 1 ? { activeTools: [] } : undefined;

/** What the system prompt of a turn is built from. */
export type TwinTurnPromptDeps = Pick<
  TwinTurnDeps,
  | "offeredTools"
  | "mode"
  | "skill"
  | "uiContext"
  | "agent"
  | "pastedData"
  | "pastedDataSource"
  | "twinNotes"
  | "declineRule"
  | "crisisRule"
>;

/** The turn's system prompt, the one `runTwinTurn` sends. */
export const twinTurnSystem = (
  deps: TwinTurnPromptDeps,
  wearables: TwinTurnWearables,
): string =>
  buildTwinSystemPrompt({
    mode: deps.mode,
    oura: wearables.oura,
    whoop: wearables.whoop,
    googleHealth: wearables.googleHealth,
    vitronic: wearables.vitronic,
    offeredTools: deps.offeredTools,
    skill: deps.skill ?? null,
    uiContext: deps.uiContext ?? null,
    agent: deps.agent ?? null,
    declineRule: deps.declineRule,
    ...(deps.crisisRule === undefined ? {} : { crisisRule: deps.crisisRule }),
    pastedData: deps.pastedData ?? null,
    ...(deps.pastedDataSource === undefined
      ? {}
      : { pastedDataSource: deps.pastedDataSource }),
    twinNotes: deps.twinNotes ?? null,
  });

type TurnStep = Readonly<{
  toolCalls: readonly Readonly<{ toolCallId: string }>[];
  toolResults: readonly (TwinTurnToolResult & Readonly<{ toolCallId: string }>)[];
}>;

const toolResultsOf = (steps: readonly TurnStep[]): readonly TwinTurnToolResult[] =>
  steps.flatMap((step) =>
    inCallOrder(step.toolCalls, step.toolResults).map((result) => ({
      toolName: result.toolName,
      input: result.input,
      output: result.output,
    })),
  );

/** The reply read against the source ids the turn's searches returned (#850). */
const parseTurn = (
  text: string,
  wearables: TwinTurnWearables,
  toolResults: readonly TwinTurnToolResult[],
): ParsedTwinAnswer =>
  parseTwinAnswer(text, wearables, new Set(referenceSources(toolResults).keys()));

/** The tools with every call run as part of one answer of the turn (#856). */
const toolsOfAnswer = (tools: ToolSet, turnId: string, answerId: string): ToolSet =>
  Object.fromEntries(
    Object.entries(tools).map(([name, each]) => {
      const { execute } = each;
      return [
        name,
        execute === undefined
          ? each
          : {
              ...each,
              execute: (input: unknown, options: Parameters<typeof execute>[1]) =>
                withinAnswer(turnId, answerId, () => execute(input, options)),
            },
      ];
    }),
  );

/**
 * The answer's text: every step's, in order, as the browser joins the text
 * parts it streamed, a step that starts mid-line on a new line
 * (`joinStepTexts`). The SDK's own `text` is the last step's only, so a model
 * that wrote its answer beside a lookup and then nothing would be stored
 * with no words although the live view showed them.
 */
export const wholeText = (steps: readonly Readonly<{ text: string }>[]): string =>
  joinStepTexts(steps.map((step) => step.text));

export const runTwinTurn = (
  deps: TwinTurnDeps,
  { turnId, answerId, messages, images, wearables, abortSignal }: TwinTurnInput,
  hooks: TwinTurnHooks,
) => {
  const tools =
    answerId === undefined ? deps.tools : toolsOfAnswer(deps.tools, turnId, answerId);
  const system = twinTurnSystem(deps, wearables);
  const maxSteps = deps.effort?.maxSteps ?? MAX_STEPS;
  const thinking = deps.effort ? thinkingProviderOptions(deps.effort) : null;

  /**
   * Text written so far, every step's, as the live view shows it and
   * `onFinish` stores it; `ended` once Stop or a model error ended the turn.
   */
  const writing = { text: "", ended: false, newStep: false };
  /** For an abort reported as an error, where the SDK hands over no steps. */
  const finishedSteps: TurnStep[] = [];

  const documentOf =
    (parsed: ParsedTwinAnswer, toolResults: readonly TwinTurnToolResult[]) =>
    async () => {
      // The skill-run, UI context, effort, images, stop and wearable sources
      // (#464) rows record the turn; they read nothing, so they are not tool calls.
      // Another answer of the same turn writes to the same session: keep
      // only the rows this answer's own tool calls wrote (#856).
      const own = answerId === undefined ? null : drainAnswerAudit(turnId, answerId);
      const toolCalls = (await deps.loadAudit(turnId)).filter(
        (row) =>
          (own === null || own.has(row.seq)) &&
          skillOfAuditTool(row.tool) === null &&
          row.tool !== UI_CONTEXT_AUDIT_TOOL &&
          row.tool !== EFFORT_AUDIT_TOOL &&
          row.tool !== CHAT_IMAGES_AUDIT_TOOL &&
          row.tool !== CHAT_STOP_AUDIT_TOOL &&
          !row.tool.startsWith(WEARABLE_SOURCES_TOOL_PREFIX),
      );
      const key = answerKey(turnId, answerId ?? null);
      const gbd = drainGbdTurn(key);
      const guidelines = drainGuidelineTurn(key);
      const knowledge = drainKnowledgeTurn(key);
      const literature = drainLiteratureTurn(key);
      return buildResponseDocumentV1({
        parsed,
        toolCalls,
        mode: deps.mode,
        gbdSources: gbd.sources,
        gbdRows: gbd.rows,
        guidelineSources: guidelines.sources,
        knowledgeSources: knowledge.sources,
        literatureSources: literature.sources,
        skill: deps.skill?.name ?? null,
        uiContext: deps.uiContext ?? null,
        twinBody: twinBodyShown(toolResults.map((result) => result.output)),
        effort: deps.effort ?? null,
      });
    };

  const stoppedWith = async (steps: readonly TurnStep[]) => {
    if (writing.ended) return;
    writing.ended = true;
    const toolResults = toolResultsOf(steps);
    const parsed = parseTurn(writing.text, wearables, toolResults);
    await hooks.onAbort({
      text: writing.text,
      parsed,
      toolResults,
      buildDocument: documentOf(parsed, toolResults),
    });
  };

  return streamText({
    model: deps.model,
    system,
    messages: modelMessagesOf(messages, images),
    tools,
    stopWhen: isStepCount(maxSteps),
    prepareStep: ({ stepNumber }) => lastStepWithoutTools(stepNumber, maxSteps),
    // Merged over the model's defaults (`think: false` on Ollama), only when on.
    ...(thinking === null ? {} : { providerOptions: thinking }),
    abortSignal,
    onChunk: ({ chunk }) => {
      if (chunk.type !== "text-delta") return;
      // A new step's words start on a new line, as `wholeText` joins them.
      if (chunk.text !== "") {
        writing.text += stepBreak(writing.text, writing.newStep) + chunk.text;
        writing.newStep = false;
      }
      hooks.onFirstToken();
    },
    onStepFinish: (step) => {
      finishedSteps.push(step);
      writing.newStep = true;
    },
    onFinish: async ({ totalUsage, steps }) => {
      // A provider may end its stream quietly on abort; that is not an answer.
      if (abortSignal?.aborted) return stoppedWith(steps);
      // An error part (a model out of time, say) has already ended the turn as
      // failed; the SDK still finishes the step, with nothing to store.
      if (writing.ended) return;
      const text = wholeText(steps);
      const toolResults = toolResultsOf(steps);
      const parsed = parseTurn(text, wearables, toolResults);
      await hooks.onFinish({
        text,
        usage: {
          inputTokens: totalUsage.inputTokens,
          outputTokens: totalUsage.outputTokens,
          totalTokens: totalUsage.totalTokens,
        },
        parsed,
        toolResults,
        buildDocument: documentOf(parsed, toolResults),
      });
    },
    onError: async ({ error }) => {
      // A provider may report the abort as an error part; the person asked for this.
      if (abortSignal?.aborted) return stoppedWith(finishedSteps);
      if (writing.ended) return;
      writing.ended = true;
      await hooks.onError(error);
    },
    onAbort: ({ steps }) => stoppedWith(steps),
  });
};
