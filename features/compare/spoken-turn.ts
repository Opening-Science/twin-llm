import { helpSentence } from "@/infrastructure/crisis-help";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import { organNamed } from "@/infrastructure/speech/organ-named";
import type { TwinFocusId } from "@/packages/anatomy/twin-focus";

import { finishedAnswer, helpAskedFor, isUnchecked, isWithheld } from "./answer-text";
import type { TurnState } from "./conversation";
import { DEFAULT_UNCHECKED_ANSWERS, type UncheckedAnswers } from "./unchecked-answers";

/**
 * Which turn was asked aloud, and the answer to read back (#616). Kept in the
 * browser only: a reloaded thread has no spoken turns. Pure.
 */

export type SpokenTurn = Readonly<{
  /** The turn's place in the conversation when it was sent. */
  index: number;
  language: SpeechLanguage;
}>;

export type SpokenAnswer = Readonly<{
  id: string;
  /** The Answer section in words, as the column shows it. */
  text: string;
  /** The turn's language, or that of the help card. */
  language: SpeechLanguage;
  /** Whether it is the help card, which comes before any other answer. */
  help: boolean;
  /**
   * Whether it has no source behind it, so the note is said before it. Never
   * the help card.
   */
  unchecked: boolean;
  prompt: string;
  /** The focus of a body twin the answer drew itself, if it drew one. */
  shownFocus: TwinFocusId | null;
}>;

/**
 * The first answer of the spoken turn that finished with words to say: the
 * one to read aloud. Null while every answer is still running, and for one
 * that failed, was stopped or withheld. An answer without a source is
 * read aloud only when such answers are shown, as the column shows it, and
 * says so first (`wordsToSpeak`). When the model asked for help, its card is
 * read in place of the model's own words, also when that answer failed or was
 * stopped, and before any other answer.
 */
export const spokenAnswer = (
  turns: readonly TurnState[],
  spoken: SpokenTurn | null,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): SpokenAnswer | null => {
  if (spoken === null) return null;
  const turn = turns[spoken.index];
  if (turn === undefined) return null;
  const answers = turn.answers.flatMap((answer) => {
    if (answer.status === "STREAMING" || answer.refusal !== undefined) return [];
    const help = helpAskedFor(answer.text, turn.prompt);
    const unfinished = answer.status !== "COMPLETE" || answer.stopped === true;
    if (help === null && (unfinished || isWithheld(answer.document, unchecked)))
      return [];
    const text = help === null ? finishedAnswer(answer.text).answer : helpSentence(help);
    if (text === "") return [];
    const shown = (answer.views ?? []).find((view) => view.kind === "twin.body");
    const shownFocus = shown?.kind === "twin.body" ? shown.spec.focus : null;
    const language = help?.language ?? spoken.language;
    return [
      {
        id: answer.id,
        text,
        language,
        help: help !== null,
        unchecked: help === null && isUnchecked(answer.document, unchecked),
        prompt: turn.prompt,
        shownFocus,
      },
    ];
  });
  return answers.find((each) => each.help) ?? answers[0] ?? null;
};

/** What was read aloud last: for which turn, and whether it was the help card. */
export type LastRead = Readonly<{ index: number; help: boolean }>;

/**
 * Whether to read this answer now: one answer per spoken turn, and after it
 * only a help card that a slower model asked for.
 */
export const readsNow = (
  answer: SpokenAnswer,
  spoken: SpokenTurn,
  last: LastRead | null,
): boolean => last?.index !== spoken.index || (answer.help && !last.help);

/**
 * Where the chat's twin turns after a spoken answer (#616): the body twin the
 * answer drew, else the organ its words name first, else the question's.
 * Null when it names none, and the twin stays as it is.
 */
export const twinTurnOf = (answer: SpokenAnswer): TwinFocusId | null =>
  answer.shownFocus ?? organNamed(answer.text, answer.prompt);

/**
 * Closing the twin card forgets where a spoken answer turned it, so the card
 * opens at its start next time rather than jumping back to that organ.
 */
export const closeTwinCard = (
  close: () => void,
  clearTurn: (turn: null) => void,
): void => {
  clearTurn(null);
  close();
};
