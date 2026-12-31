import {
  agentIdOfAutoColumn,
  autoChoiceLineFor,
  DEFAULT_AGENT_ID,
  routeAgent,
} from "@/infrastructure/agent-router";
import { AGENT_ID_PREFIX, isAgentModelId } from "@/infrastructure/agents";
import { effortLine } from "@/infrastructure/chat-effort";
import {
  AUTO_MODEL_ID,
  type CatalogModel,
  modelCanSee,
  parsePairedModelId,
  turnAgentOf,
} from "@/infrastructure/model-catalog";
import { friendlyModelName } from "@/infrastructure/model-names";
import type { ResponseDocumentV1 } from "@/infrastructure/response-document/document-v1";
import type { StatusTone } from "@/infrastructure/ui-kit/status-badge";
import type { StepState, TraceState } from "@/infrastructure/ui-kit/step-trace-model";

import { listsNoSpecialist } from "./chat-modes";
import type { AnswerState, ToolCard } from "./conversation";
import { cardOutcome } from "./tool-cards";

/**
 * The words of a column's header (SPEC 4). Pure.
 */

/** The badge's letter: the first letter or digit of the display name. */
export const badgeLetter = (name: string): string =>
  (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? "?").toUpperCase();

/** The raw model id under the name, only for a fine-tune with a friendly name. */
export const fineTuneId = (modelId: string): string | null =>
  friendlyModelName(modelId) === null ? null : modelId;

/**
 * Which specialist Auto chose, on which model, and why; null for any other
 * answer. The model is Auto's own base model when the catalog says, else the
 * specialist's; it is left out when the catalog no longer offers the
 * specialist. With the "Specialists" switch off Auto had nobody to choose
 * from, so the line says that it answered as General.
 */
export const autoLine = (
  answer: Readonly<{ modelId: string; modelName: string }>,
  prompt: string,
  catalog: readonly CatalogModel[] | null,
): string | null => {
  if (answer.modelId !== AUTO_MODEL_ID) return null;
  const auto = catalog?.find((row) => row.id === AUTO_MODEL_ID)?.agent;
  const asGeneral =
    listsNoSpecialist(catalog) &&
    agentIdOfAutoColumn(answer.modelName) === DEFAULT_AGENT_ID;
  if (asGeneral && routeAgent(prompt, [DEFAULT_AGENT_ID]).topic === null) {
    return auto === undefined
      ? "Auto answered as General."
      : `Auto answered as General on ${auto.baseModelName}.`;
  }
  const modelNameOf = (agentId: string): string | null => {
    if (catalog === null) return null;
    if (asGeneral) return auto?.baseModelName ?? null;
    const specialist = catalog.find((row) => row.id === `${AGENT_ID_PREFIX}${agentId}`);
    if (specialist === undefined) return null;
    return auto?.baseModelName ?? specialist.agent?.baseModelName ?? null;
  };
  return autoChoiceLineFor(prompt, answer.modelName, modelNameOf);
};

/**
 * Whether a column's answer was written without the turn's images: the turn
 * had some, and the model it ran on (an agent's or Auto's pick's base model,
 * found as the chat route finds it) does not list `vision`. False when the
 * catalog did not load or no longer lists the agent that answered (the
 * "Specialists" switch is off), so the note is never shown on a guess, and for
 * an answer no model gave.
 */
export const imagesNotSeen = (
  answer: Pick<AnswerState, "modelId" | "modelName" | "status" | "refusal">,
  turn: Readonly<{ prompt: string; imageCount?: number }>,
  catalog: readonly CatalogModel[] | null,
): boolean => {
  if ((turn.imageCount ?? 0) === 0 || catalog === null) return false;
  if (answer.refusal !== undefined || answer.status === "FAILED") return false;
  const agent = turnAgentOf(answer.modelId, catalog, turn.prompt, answer.modelName);
  const ranOn =
    agent?.baseModelId ?? parsePairedModelId(answer.modelId)?.modelId ?? answer.modelId;
  const unlisted = isAgentModelId(ranOn) && !catalog.some((row) => row.id === ranOn);
  return !unlisted && !modelCanSee(ranOn, catalog);
};

/** A card's state as a step of the trace: no data is a step that ran and found nothing. */
export const stepStateOf = (card: Pick<ToolCard, "state" | "didNotRun">): StepState =>
  card.state === "running"
    ? "current"
    : card.state === "error"
      ? "failed"
      : card.state === "refused"
        ? card.didNotRun === true
          ? "refused"
          : "skipped"
        : "done";

/** The trace works while the answer streams or its number check runs, then settles. */
export const traceStateOf = (
  answer: Pick<AnswerState, "status" | "reviewing">,
): TraceState =>
  answer.status === "STREAMING" || answer.reviewing === true
    ? "working"
    : answer.status === "COMPLETE"
      ? "done"
      : "failed";

const BADGE_TONES: Readonly<Record<ReturnType<typeof cardOutcome>, StatusTone>> = {
  Running: "neutral",
  Done: "ok",
  "No data": "off",
  Refused: "off",
  Failed: "warn",
};

/** A card's badge: its outcome in words and the tone that goes with it. */
export const cardBadge = (
  card: Pick<ToolCard, "state" | "didNotRun">,
): Readonly<{ label: ReturnType<typeof cardOutcome>; tone: StatusTone }> => {
  const label = cardOutcome(card);
  return { label, tone: BADGE_TONES[label] };
};

/** The effort line, only when the answer ran at an effort other than Balanced. */
export const answerEffortLine = (
  document: Pick<ResponseDocumentV1, "effort"> | null | undefined,
): string | null => {
  const effort = document?.effort;
  if (effort === undefined || effort.level === "balanced") return null;
  return effortLine({
    level: effort.level,
    thinking: effort.thinking,
    maxSteps: effort.max_steps,
    review: effort.review,
  });
};
