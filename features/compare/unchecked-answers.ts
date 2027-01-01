import type { SpeechLanguage } from "@/infrastructure/speech/contract";

/**
 * Answers without a source: what the chat does with a finished answer whose
 * response document abstained because no data and no source is behind it: the
 * model looked nothing up, or looked and found nothing. Hide (the default)
 * hides it; Show with a warning shows its words
 * under a note that nothing was checked, and keeps it in the conversation so
 * a follow-up question has its context. Pure.
 *
 * Display and history only: the response document, its `abstained` flag, the
 * audit and the evaluation stay as they are. A declined medication or dosing
 * answer stays withheld in both. The choice lives in one cookie so a saved
 * thread and its export, read on the server, follow it too.
 */

export type UncheckedAnswers = "withhold" | "show";

export const DEFAULT_UNCHECKED_ANSWERS: UncheckedAnswers = "withhold";

export const UNCHECKED_ANSWERS_COOKIE = "twinllm-unchecked-answers";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** Only the exact value `show` shows them; anything else, or nothing, withholds. */
export const uncheckedAnswersFromCookie = (
  value: string | undefined,
): UncheckedAnswers => (value === "show" ? "show" : DEFAULT_UNCHECKED_ANSWERS);

/** The cookie as `document.cookie` takes it. */
export const uncheckedAnswersCookie = (choice: UncheckedAnswers): string =>
  `${UNCHECKED_ANSWERS_COOKIE}=${choice}; Path=/; Max-Age=${String(ONE_YEAR_S)}; SameSite=Lax`;

/** The muted note over an answer shown without a source, on screen and in the export. */
export const UNCHECKED_NOTE =
  "Not checked against your records. TwinLLM found no data or source behind this answer, so its numbers may be invented.";

/** The same note as it is said before an answer read aloud, in each voice language. */
export const SPOKEN_UNCHECKED_NOTE: Readonly<Record<SpeechLanguage, string>> = {
  en: "Not checked against your records. Values in this answer may be invented.",
  de: "Nicht mit deinen Daten abgeglichen. Werte in dieser Antwort können erfunden sein.",
};

/**
 * What to read aloud for an answer: its words, after the note when nothing was
 * checked. The note comes first, so it is heard before any value and a long
 * answer that is cut short, or stopped, still had it.
 */
export const wordsToSpeak = (
  text: string,
  unchecked: boolean,
  language: SpeechLanguage,
): string => (unchecked ? `${SPOKEN_UNCHECKED_NOTE[language]}\n\n${text}` : text);

export const UNCHECKED_ANSWERS_TITLE = "Answers without a source";

export const UNCHECKED_ANSWERS_COPY: Readonly<
  Record<UncheckedAnswers, Readonly<{ label: string; line: string }>>
> = {
  withhold: {
    label: "Hide",
    line: "Hidden. Later questions won't see it.",
  },
  show: {
    label: "Show with a warning",
    line: "Shown with a warning. Later questions build on it. Its numbers may be invented.",
  },
};
