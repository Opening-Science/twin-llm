import { type DataMode, requestDataMode } from "@/infrastructure/data-mode-policy";
import {
  CATEGORY,
  type ModelDisclosure,
  type UnrecordedModelCall,
} from "@/infrastructure/disclosure-ledger";
import { splitThinking } from "@/infrastructure/think-block";

import type { StarterGenerate } from "./starter-questions";

/**
 * The model call behind the starter questions, with every outside piece
 * injected: the route passes the catalog read, `resolveLanguageModel` and
 * `streamText`. Kept here so the rules that matter are tested: whether the
 * person has linked data reaches the provider policy, which refuses
 * third-party providers when it is true; and `recordSend` runs after the
 * policy and before the model call, so a personal request to a hosted model
 * is in the audit chain first. A failed `recordSend` throws, the model is not
 * called, and the starter step shows its fixed starters.
 *
 * The model gets `starterDisclosure`: a model that is not on this machine
 * writes the request to the disclosure ledger (#140) before it is sent; a
 * request that cannot be recorded is not sent, and the fixed starters show.
 * The person's interest goes with it as what they typed (#414), so the free
 * text check does not count a stored value they wrote there themselves.
 *
 * The reply is streamed only so the page can follow it: "Loading the model"
 * until the first part arrives, then "Writing three questions" with the
 * reasoning the model gives, as reasoning parts or as a `<think>` block in its
 * text. The questions themselves are still read from the whole reply.
 */

export type StarterModelDeps<Model> = Readonly<{
  /** The default model selection, first choice first; `null` when unreachable. */
  loadModelIds: () => Promise<readonly string[] | null>;
  resolveModel: (
    modelId: string,
    options: Readonly<{
      hasWearableNarrative: boolean;
      disclosure: ModelDisclosure | UnrecordedModelCall;
      typed?: readonly string[];
    }>,
  ) => Model;
  dataMode: () => DataMode;
  /** Writes the audit event when this request needs one; throws if it cannot. */
  recordSend: (
    input: Readonly<{ actor: string; modelId: string; hasWearableNarrative: boolean }>,
  ) => Promise<void>;
  streamText: (
    input: Readonly<{
      model: Model;
      system: string;
      prompt: string;
      abortSignal: AbortSignal;
      maxRetries: number;
    }>,
  ) => Readonly<{ fullStream: AsyncIterable<StarterStreamPart> }>;
}>;

/** The parts of a model stream the starter step reads; the rest are skipped. */
export type StarterStreamPart =
  | Readonly<{ type: "text-delta" | "reasoning-delta"; text: string }>
  | Readonly<{ type: "error"; error: unknown }>
  | Readonly<{ type: string }>;

const isDelta = (
  part: StarterStreamPart,
): part is Readonly<{ type: "text-delta" | "reasoning-delta"; text: string }> =>
  (part.type === "text-delta" || part.type === "reasoning-delta") && "text" in part;

/** What a starter request carries: the person's onboarding answers and linked source names. */
export const starterDisclosure = (
  actor: string,
  mode: DataMode,
  hasLinkedData: boolean,
): ModelDisclosure => ({
  actor,
  sessionId: actor,
  threadId: null,
  purpose: "starter questions",
  categories: [CATEGORY.onboarding],
  refs: [],
  synthetic: requestDataMode(mode, hasLinkedData) === "synthetic",
});

export const createStarterGenerate =
  <Model>(deps: StarterModelDeps<Model>) =>
  (hasLinkedData: boolean, actor: string): StarterGenerate =>
  async ({ system, prompt, abortSignal, typed, onProgress }) => {
    onProgress?.({ kind: "step", step: "model" });
    const modelId = (await deps.loadModelIds())?.[0];
    if (!modelId) throw new Error("No model in the active catalog");
    const model = deps.resolveModel(modelId, {
      hasWearableNarrative: hasLinkedData,
      disclosure: starterDisclosure(actor, deps.dataMode(), hasLinkedData),
      typed,
    });
    await deps.recordSend({ actor, modelId, hasWearableNarrative: hasLinkedData });
    const { fullStream } = deps.streamText({
      model,
      system,
      prompt,
      abortSignal,
      maxRetries: 0,
    });
    let text = "";
    let shownThinking = "";
    let writing = false;
    for await (const part of fullStream) {
      if (part.type === "error" && "error" in part) throw part.error;
      if (!isDelta(part)) continue;
      if (!writing) {
        writing = true;
        onProgress?.({ kind: "step", step: "writing" });
      }
      if (part.type === "reasoning-delta") {
        if (part.text !== "") onProgress?.({ kind: "reasoning", delta: part.text });
        continue;
      }
      text += part.text;
      // A model that thinks in its text (qwen3) streams a `<think>` block: pass
      // on what it adds, never the tags or the questions after it.
      const thinking = splitThinking(text).thinking ?? "";
      if (thinking.length > shownThinking.length && thinking.startsWith(shownThinking)) {
        onProgress?.({ kind: "reasoning", delta: thinking.slice(shownThinking.length) });
        shownThinking = thinking;
      }
    }
    return text;
  };
