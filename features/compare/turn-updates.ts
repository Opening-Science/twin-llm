import { referenceSources } from "@/infrastructure/claim-sources";
import { numberSources } from "@/infrastructure/number-sources";
import {
  parseTwinAnswer,
  type WearableSummaries,
} from "@/infrastructure/parse-twin-answer";
import type { UiContext } from "@/infrastructure/ui-context";

import type { StreamProgress, StreamResult } from "./answer-stream";
import type { AnswerState, PickedModel, PromptSend, TurnState } from "./conversation";
import { personRefs } from "./person-links";

/**
 * The conversation's state changes, as pure functions (SPEC 2.3, 2.7, 8,
 * 10.11). Each returns new state; nothing here reads the network.
 */

/** True while a scheduled turn's answer is still being written on the server (SPEC 2.8). */
export const scheduledStillWriting = (turns: readonly TurnState[]): boolean =>
  turns.some(
    (turn) =>
      turn.scheduled === true && turn.answers.some((a) => a.status === "STREAMING"),
  );

const streamingAnswer = (
  id: string,
  modelId: string,
  modelName: string,
): AnswerState => ({
  id,
  modelId,
  modelName,
  status: "STREAMING",
  text: "",
  metrics: null,
});

type TurnExtras = Readonly<{ uiContext?: UiContext }>;

const turnOf = (
  id: string,
  send: PromptSend,
  answers: readonly AnswerState[],
  extras: TurnExtras,
): TurnState => ({
  id,
  prompt: send.prompt,
  ...(send.label === null ? {} : { label: send.label }),
  answers,
  ...(send.skill === null ? {} : { skill: send.skill }),
  effort: send.effort,
  ...(extras.uiContext === undefined ? {} : { uiContext: extras.uiContext }),
  ...(send.images === undefined || send.images.length === 0
    ? {}
    : { images: send.images, imageCount: send.images.length }),
});

/** Shown at once while the server writes the turn; nothing streams against it. */
export const provisionalTurn = (
  id: string,
  send: PromptSend,
  extras: TurnExtras = {},
): TurnState => ({
  ...turnOf(
    id,
    send,
    send.models.map((model) =>
      streamingAnswer(`${id}:${model.id}`, model.id, model.name),
    ),
    extras,
  ),
  provisional: true,
});

/** The server's ids in place of the provisional ones; same prompt, label, skill, effort, context. */
export const confirmedTurn = (
  provisional: TurnState,
  written: Readonly<{
    turnId: string;
    responses: readonly Readonly<{ id: string; modelId: string; modelName: string }>[];
  }>,
): TurnState => {
  const { provisional: _wasProvisional, ...rest } = provisional;
  return {
    ...rest,
    id: written.turnId,
    answers: written.responses.map((row) =>
      streamingAnswer(row.id, row.modelId, row.modelName),
    ),
  };
};

/** An incognito turn: browser ids only (`<turn id>:<model id>`), streaming at once. */
export const incognitoTurn = (turnId: string, send: PromptSend): TurnState =>
  turnOf(
    turnId,
    send,
    send.models.map((model) =>
      streamingAnswer(`${turnId}:${model.id}`, model.id, model.name),
    ),
    {},
  );

export const withTurnReplaced = (
  turns: readonly TurnState[],
  turnId: string,
  next: TurnState | null,
): TurnState[] =>
  turns.flatMap((turn) => (turn.id !== turnId ? [turn] : next === null ? [] : [next]));

/** One answer changed; every other turn and column untouched. */
export const withAnswer = (
  turns: readonly TurnState[],
  answerId: string,
  change: (answer: AnswerState) => AnswerState,
): TurnState[] =>
  turns.map((turn) =>
    turn.answers.some((answer) => answer.id === answerId)
      ? {
          ...turn,
          answers: turn.answers.map((answer) =>
            answer.id === answerId ? change(answer) : answer,
          ),
        }
      : turn,
  );

/** A progress snapshot while the answer streams. A stopped column takes none. */
export const withProgress =
  (progress: StreamProgress) =>
  (answer: AnswerState): AnswerState =>
    answer.status !== "STREAMING"
      ? answer
      : {
          ...answer,
          text: progress.text,
          tools: progress.tools,
          views: progress.views,
          profileFrame: progress.profileFrame,
          reviewing: progress.reviewing,
        };

/** "Try again": streaming again with nothing kept but a model change still to store. */
export const retriedAnswer = (answer: AnswerState): AnswerState => ({
  ...streamingAnswer(answer.id, answer.modelId, answer.modelName),
  ...(answer.modelChanged === true ? { modelChanged: true } : {}),
});

/**
 * "Change model": streaming again on another model with nothing kept, as
 * "Try again" does, under the new model's id and name. The column keeps its
 * id, which is the stored row's.
 */
export const modelChangedAnswer =
  (model: PickedModel) =>
  (answer: AnswerState): AnswerState =>
    answer.status === "STREAMING" || answer.modelId === model.id
      ? answer
      : { ...streamingAnswer(answer.id, model.id, model.name), modelChanged: true };

/** The person pressed Stop: failed, stopped, no longer reviewing, nothing measured. */
export const stoppedAnswer = (answer: AnswerState): AnswerState =>
  answer.status !== "STREAMING"
    ? answer
    : { ...answer, status: "FAILED", stopped: true, reviewing: false, metrics: null };

/**
 * The one update after a stream ends (unless stopped): final status, lost
 * and timed-out flags, refusal, metrics, document, number sources and completion time (only
 * on COMPLETE), and the reasoning and cited values parsed from the full
 * reply against the summaries read just now.
 */
export const finishedAnswer = (
  answer: AnswerState,
  result: StreamResult,
  summaries: WearableSummaries | null,
  now: Date,
): AnswerState => {
  if (answer.status !== "STREAMING") return answer;
  const complete = result.ending === "COMPLETE";
  const parsed = parseTwinAnswer(result.text, summaries);
  const { refusal: _drop, lost: _lost, timedOut: _timedOut, ...rest } = answer;
  return {
    ...rest,
    status: complete ? "COMPLETE" : "FAILED",
    text: result.text,
    tools: result.tools,
    views: result.views,
    profileFrame: result.profileFrame,
    reviewing: false,
    ...(result.ending === "LOST" ? { lost: true } : {}),
    ...(result.timedOut === true ? { timedOut: true } : {}),
    ...(result.refusal === null ? {} : { refusal: result.refusal }),
    metrics: complete ? result.metrics : null,
    document: result.document,
    reasoningText: parsed.reasoningText,
    attribution: parsed.attribution,
    ...(complete
      ? {
          numberSources: numberSources(result.text, result.toolParts),
          citeSources: [...referenceSources(result.toolParts).values()],
          personRefs: personRefs(result.text, result.toolParts),
          completedAt: now.toISOString(),
        }
      : {}),
  };
};

/** Answers that need a stream: streaming, and in a turn that is neither provisional nor scheduled. */
export const answersToStream = (
  turns: readonly TurnState[],
): readonly Readonly<{ turn: TurnState; answer: AnswerState }>[] =>
  turns.flatMap((turn) =>
    turn.provisional === true || turn.scheduled === true
      ? []
      : turn.answers.flatMap((answer) =>
          answer.status === "STREAMING" ? [{ turn, answer }] : [],
        ),
  );

/** Scheduled turns from a refreshed server read, in place of the screen's copies (SPEC 2.8). */
export const withScheduledFrom = (
  turns: readonly TurnState[],
  fresh: readonly TurnState[],
): TurnState[] =>
  turns.map((turn) =>
    turn.scheduled === true ? (fresh.find((each) => each.id === turn.id) ?? turn) : turn,
  );

/** How long a lost answer keeps reading its stored row before it shows the lost notice. */
export const STORED_READ_LIMIT_MS = 15 * 60_000;

/**
 * A lost answer of a stored thread reads its row again (#1012): the server
 * keeps writing and stores the whole answer after the connection closes, as
 * a hidden window or a sleeping Mac can make it. Incognito keeps no row.
 */
export const readingStored = (answer: AnswerState, now: Date): AnswerState =>
  answer.lost === true && answer.status === "FAILED"
    ? { ...answer, readingStoredSince: now.toISOString() }
    : answer;

/** Whether any column is reading its stored answer. */
export const readingStoredAnswers = (turns: readonly TurnState[]): boolean =>
  turns.some((turn) => turn.answers.some((a) => a.readingStoredSince !== undefined));

/**
 * Takes the stored answer from a fresh server read for each column reading
 * one: once the row is no longer being written, the column shows it as a
 * reload would. A row still being written keeps the column reading, until
 * `STORED_READ_LIMIT_MS`; a row that is gone, or the limit, leaves the
 * lost notice.
 */
export const withStoredAnswers = (
  turns: readonly TurnState[],
  fresh: readonly TurnState[],
  now: Date,
): TurnState[] =>
  turns.map((turn) =>
    turn.answers.every((answer) => answer.readingStoredSince === undefined)
      ? turn
      : {
          ...turn,
          answers: turn.answers.map((answer) => {
            if (answer.readingStoredSince === undefined) return answer;
            const { readingStoredSince, ...lost } = answer;
            const stored = fresh
              .find((each) => each.id === turn.id)
              ?.answers.find((each) => each.id === answer.id);
            if (stored === undefined) return lost;
            if (stored.status !== "STREAMING") return stored;
            const waited = now.getTime() - new Date(readingStoredSince).getTime();
            return waited >= STORED_READ_LIMIT_MS ? lost : answer;
          }),
        },
  );

/** Summaries as the wearables route returns them; anything else reads as none. */
export const summariesOf = (body: unknown): WearableSummaries | null => {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  const pick = <K extends keyof WearableSummaries>(key: K): WearableSummaries[K] =>
    typeof record[key] === "object" && record[key] !== null
      ? (record[key] as WearableSummaries[K])
      : null;
  return {
    oura: pick("oura"),
    whoop: pick("whoop"),
    googleHealth: pick("googleHealth"),
    vitronic: pick("vitronic"),
  };
};
