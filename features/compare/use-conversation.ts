"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { imageOnlyTitle } from "@/infrastructure/chat-images";
import {
  type Help,
  helpNeeded,
  helpNeededIn,
  keptHelp,
  stayingHelp,
  withSeriousSign,
} from "@/infrastructure/crisis-check";
import { incognitoSessionId } from "@/infrastructure/incognito";
import { useThreadHistory } from "@/infrastructure/thread-history-store";
import { buildUiContext, type UiState } from "@/infrastructure/ui-context";

import { type AnswerRequest, streamAnswer } from "./answer-stream";
import type { AnswerState, PickedModel, PromptSend, TurnState } from "./conversation";
import { historyForTurn } from "./model-history";
import { showThreadAddress } from "./screen-rules";
import { startTurn } from "./start-turn";
import { stopAnswer } from "./stop-answers";
import type { UncheckedAnswers } from "./unchecked-answers";
import {
  answersToStream,
  confirmedTurn,
  finishedAnswer,
  incognitoTurn,
  modelChangedAnswer,
  provisionalTurn,
  readingStored,
  readingStoredAnswers,
  retriedAnswer,
  scheduledStillWriting,
  stoppedAnswer,
  summariesOf,
  withAnswer,
  withProgress,
  withScheduledFrom,
  withStoredAnswers,
  withTurnReplaced,
} from "./turn-updates";
import { readStoredTurns } from "./stored-turns";

/**
 * One conversation's state and its streams (SPEC 2.3, 2.8, 7.7–7.8, 8).
 *
 * Every column in the streaming state with no open stream gets exactly one
 * request, whether it was just sent, retried, moved to another model, or
 * found still writing when a saved thread opened. Provisional and scheduled
 * turns never stream from here. Stop ends only the streams this tab opened.
 */

/** Fixed sentence for a turn that could not start for an unexpected reason. */
export const TURN_DID_NOT_START = "Your prompt didn't go through. Send it again.";

/** How often a lost answer reads its stored row again (#1012). */
export const STORED_READ_MS = 5_000;

/** How often a thread with a scheduled answer still being written reads its rows again. */
export const SCHEDULED_REFRESH_MS = 5_000;

type OpenStream = Readonly<{
  controller: AbortController;
  turnId: string;
  modelId: string;
}>;

/**
 * The help on screen. `staying` is the help this chat has seen that stays
 * (`stayingHelp`), kept apart from the help shown: a stopped question is in no
 * turn, so a later physical emergency must not make the chat forget it.
 * `shown` counts, so asking again brings the card back into view.
 */
export type HelpOnScreen = Readonly<{
  help: Help;
  staying: Help | null;
  shown: number;
}>;

/** The card for one more help, on top of what this chat has already seen. */
export const nextHelp = (help: Help, current: HelpOnScreen | null): HelpOnScreen => ({
  help,
  staying: keptHelp(stayingHelp(help), current?.staying ?? null),
  shown: (current?.shown ?? 0) + 1,
});

/**
 * The help a question about to be sent needs: its own words first, then the
 * help kept from the chat (`keptHelp`), from its saved questions and from the
 * ones stopped since. A serious sign in it is answered on the same card, above
 * the kept help or, after the asker's own crisis, below it.
 * Null: send it.
 */
export const helpBeforeSending = (
  prompt: string,
  turns: readonly Pick<TurnState, "prompt">[],
  current: HelpOnScreen | null,
): HelpOnScreen | null => {
  const help =
    helpNeeded(prompt) ??
    withSeriousSign(
      keptHelp(
        current?.staying ?? null,
        helpNeededIn([...turns.map((turn) => turn.prompt), prompt]),
      ),
      prompt,
    );
  return help === null ? null : nextHelp(help, current);
};

type Options = Readonly<{
  threadId: string | null;
  initialTurns: readonly TurnState[];
  incognito: boolean;
  /** Whether an answer that looked nothing up stays in the history sent on. */
  uncheckedAnswers: UncheckedAnswers;
  /** What is on screen now, for the on-screen context a saved turn carries. */
  uiOf: (turns: readonly TurnState[], twinOpen: boolean) => UiState;
}>;

const randomId = (): string => crypto.randomUUID();

const readSummaries = async () => {
  try {
    const response = await fetch("/api/wearables/summary");
    return response.ok ? summariesOf(await response.json()) : null;
  } catch {
    return null;
  }
};

const displayTitle = (send: PromptSend): string =>
  send.label ??
  (send.prompt === "" && (send.images?.length ?? 0) > 0
    ? imageOnlyTitle(send.images?.length ?? 0)
    : send.prompt);

export const useConversation = ({
  threadId: initialThreadId,
  initialTurns,
  incognito,
  uncheckedAnswers,
  uiOf,
}: Options) => {
  const router = useRouter();
  const history = useThreadHistory();
  const [turns, setTurns] = useState<readonly TurnState[]>(initialTurns);
  const [threadId, setThreadId] = useState<string | null>(initialThreadId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState<HelpOnScreen | null>(null);
  /** Where the twin card sits: after this many turns; null when closed. */
  const [twinAt, setTwinAt] = useState<number | null>(null);
  const open = useRef(new Map<string, OpenStream>());
  const twinOpenRef = useRef(false);
  useEffect(() => {
    twinOpenRef.current = twinAt !== null;
  }, [twinAt]);
  const turnsRef = useRef(turns);
  const uiRef = useRef(uiOf);
  const uncheckedRef = useRef(uncheckedAnswers);
  useEffect(() => {
    turnsRef.current = turns;
    uiRef.current = uiOf;
    uncheckedRef.current = uncheckedAnswers;
  }, [turns, uiOf, uncheckedAnswers]);

  // A refreshed server read brings scheduled answers as they are written.
  const [seenInitial, setSeenInitial] = useState(initialTurns);
  if (seenInitial !== initialTurns) {
    setSeenInitial(initialTurns);
    setTurns((current) => withScheduledFrom(current, initialTurns));
  }

  const openStream = useCallback(
    (turn: TurnState, answer: AnswerState) => {
      const controller = new AbortController();
      open.current.set(answer.id, {
        controller,
        turnId: turn.id,
        modelId: answer.modelId,
      });
      const request: AnswerRequest = {
        modelId: answer.modelId,
        ...(incognito ? {} : { turnId: turn.id }),
        messages: historyForTurn(
          turnsRef.current,
          turn.id,
          answer.modelId,
          uncheckedRef.current,
        ),
        ...(turn.skill ? { skill: turn.skill } : {}),
        ...(incognito || turn.uiContext === undefined
          ? {}
          : { uiContext: turn.uiContext }),
        ...(turn.effort === undefined ? {} : { effort: turn.effort }),
        ...(incognito || answer.modelChanged !== true
          ? {}
          : { changesAnswerId: answer.id }),
      };
      void streamAnswer(
        request,
        (progress) =>
          setTurns((current) => withAnswer(current, answer.id, withProgress(progress))),
        undefined,
        { incognito, signal: controller.signal },
      ).then(async (result) => {
        const release = () => {
          if (open.current.get(answer.id)?.controller === controller) {
            open.current.delete(answer.id);
          }
        };
        if (result.aborted || controller.signal.aborted) {
          release();
          return;
        }
        // The linked wearables may have synced while the answer ran.
        const summaries = await readSummaries();
        setTurns((current) =>
          withAnswer(current, answer.id, (each) => {
            const finished = finishedAnswer(each, result, summaries, new Date());
            return incognito ? finished : readingStored(finished, new Date());
          }),
        );
        release();
      });
    },
    [incognito],
  );

  // One stream per streaming column that has none.
  useEffect(() => {
    for (const { turn, answer } of answersToStream(turns)) {
      if (!open.current.has(answer.id)) openStream(turn, answer);
    }
  }, [turns, openStream]);

  // A scheduled answer still being written: read the rows again until none is.
  const writing = scheduledStillWriting(turns);
  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(() => router.refresh(), SCHEDULED_REFRESH_MS);
    return () => clearInterval(timer);
  }, [writing, router]);

  // A lost answer of a stored thread: read its row until the server has
  // finished it (#1012). A server action, not a refresh, so the screen keeps
  // its state and no second stream starts.
  const reading = !incognito && threadId !== null && readingStoredAnswers(turns);
  useEffect(() => {
    if (!reading || threadId === null) return;
    const timer = setInterval(() => {
      void readStoredTurns(threadId).then((stored) => {
        if (stored !== null)
          setTurns((current) => withStoredAnswers(current, stored, new Date()));
      });
    }, STORED_READ_MS);
    return () => clearInterval(timer);
  }, [reading, threadId, incognito]);

  const streaming = answersToStream(turns).length > 0;

  /**
   * Shows the help a question needs and says whether it did. The prompt bar
   * asks this first, so help also shows when nothing could be sent.
   */
  const showHelpFor = useCallback(
    (prompt: string): boolean => {
      const needed = helpBeforeSending(prompt, turnsRef.current, help);
      if (needed !== null) setHelp(needed);
      return needed !== null;
    },
    [help],
  );

  const send = useCallback(
    async (prompt: PromptSend) => {
      setError(null);
      // Here, before anything leaves the browser, so help needs no model and no server.
      if (showHelpFor(prompt.prompt)) return;
      setHelp(null);
      if (incognito) {
        setTurns((current) => [
          ...current,
          incognitoTurn(incognitoSessionId(randomId), prompt),
        ]);
        return;
      }
      const context =
        buildUiContext(uiRef.current(turnsRef.current, twinOpenRef.current)) ?? undefined;
      const provisionalId = `provisional-${randomId()}`;
      setTurns((current) => [
        ...current,
        provisionalTurn(
          provisionalId,
          prompt,
          context === undefined ? {} : { uiContext: context },
        ),
      ]);
      setSending(true);
      const result = await startTurn({
        threadId,
        prompt: prompt.prompt,
        models: prompt.models,
        skill: prompt.skill,
        label: prompt.label,
        imageCount: prompt.images?.length ?? 0,
      }).catch(() => ({ ok: false as const, error: TURN_DID_NOT_START }));
      setSending(false);
      if (!result.ok) {
        setTurns((current) => withTurnReplaced(current, provisionalId, null));
        if ("help" in result && result.help !== undefined) {
          const { help: needed } = result;
          setHelp((current) => nextHelp(needed, current));
        } else {
          setError(result.error);
        }
        return;
      }
      setTurns((current) => {
        const provisional = current.find((turn) => turn.id === provisionalId);
        return provisional === undefined
          ? current
          : withTurnReplaced(current, provisionalId, confirmedTurn(provisional, result));
      });
      if (threadId === null) {
        setThreadId(result.threadId);
        // No navigation: the open streams must survive.
        showThreadAddress(result.threadId);
      }
      history.noteThreadTouched({
        id: result.threadId,
        title:
          threadId === null
            ? result.threadTitle || displayTitle(prompt)
            : result.threadTitle,
        modelCount: prompt.models.length,
      });
    },
    [showHelpFor, history, incognito, threadId],
  );

  const stop = useCallback(() => {
    const streams = [...open.current.entries()];
    open.current.clear();
    for (const [, stream] of streams) stream.controller.abort();
    setTurns((current) =>
      streams.reduce<readonly TurnState[]>(
        (all, [answerId]) => withAnswer(all, answerId, stoppedAnswer),
        current,
      ),
    );
    if (incognito) return;
    for (const [, stream] of streams) {
      void stopAnswer({ turnId: stream.turnId, modelId: stream.modelId });
    }
  }, [incognito]);

  const retry = useCallback((answerId: string) => {
    setTurns((current) => withAnswer(current, answerId, retriedAnswer));
  }, []);

  const changeModel = useCallback((answerId: string, model: PickedModel) => {
    setTurns((current) => withAnswer(current, answerId, modelChangedAnswer(model)));
  }, []);

  const openTwin = useCallback(() => {
    setTwinAt((at) => at ?? turnsRef.current.length);
  }, []);

  return {
    turns,
    threadId,
    sending,
    streaming,
    error,
    help,
    showHelpFor,
    twinAt,
    send,
    stop,
    retry,
    changeModel,
    openTwin,
    closeTwin: () => setTwinAt(null),
  };
};

export type Conversation = ReturnType<typeof useConversation>;
