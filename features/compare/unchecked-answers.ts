/**
 * Answers with no lookup: what the chat does with a finished answer whose
 * response document abstained because the model looked nothing up. Withhold
 * (the default) hides it, as before; Show with a warning shows its words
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

/** The muted note over an answer shown with no lookup, on screen and in the export. */
export const UNCHECKED_NOTE =
  "Not checked against your records: this model looked nothing up, so values in it may be invented.";

export const UNCHECKED_ANSWERS_TITLE = "Answers with no lookup";

export const UNCHECKED_ANSWERS_COPY: Readonly<
  Record<UncheckedAnswers, Readonly<{ label: string; line: string }>>
> = {
  withhold: {
    label: "Withhold",
    line: "An answer that looked nothing up is hidden, and later questions do not see it.",
  },
  show: {
    label: "Show with a warning",
    line: "An answer that looked nothing up is shown with a note, and later questions build on it. Values in it may be invented.",
  },
};
