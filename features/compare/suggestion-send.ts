/**
 * Suggested questions on an empty thread (SPEC 7.6). A chip writes its short
 * question into the box; sent unchanged, or with text added after it, the
 * turn sends the chip's grounded prompt (plus the added text) and the bubble
 * shows what was typed. Any other edit sends what was typed. Pure.
 */

export type SuggestedQuestion = Readonly<{ label: string; prompt: string }>;

export type Suggestions = Readonly<{
  heading: string;
  questions: readonly SuggestedQuestion[];
  /** The synthetic subject the chips are about, when the server named one. */
  subjectRef?: string;
}>;

export const MAX_CHIPS = 5;

/** A synthetic subject_ref, as the cohort stores it. */
const SUBJECT_REF = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

const isQuestion = (value: unknown): value is SuggestedQuestion =>
  typeof value === "object" &&
  value !== null &&
  "label" in value &&
  "prompt" in value &&
  typeof value.label === "string" &&
  typeof value.prompt === "string" &&
  value.label.trim() !== "" &&
  value.prompt.trim() !== "";

/** The server's answer, or null when it is not the expected shape. */
export const parseSuggestions = (value: unknown): Suggestions | null => {
  if (typeof value !== "object" || value === null) return null;
  if (!("heading" in value) || !("questions" in value)) return null;
  const { heading, questions } = value;
  if (typeof heading !== "string" || !Array.isArray(questions)) return null;
  const kept = questions.filter(isQuestion).slice(0, MAX_CHIPS);
  const subject = "subject" in value ? value.subject : undefined;
  const ref =
    typeof subject === "object" && subject !== null && "ref" in subject
      ? subject.ref
      : undefined;
  return typeof ref === "string" && SUBJECT_REF.test(ref) && ref.length === 36
    ? { heading, questions: kept, subjectRef: ref.toLowerCase() }
    : { heading, questions: kept };
};

export type ChipSend = Readonly<{ prompt: string; label: string | null }>;

/** What a typed box sends, given the chip last picked (or none). */
export const chipSend = (typed: string, chip: SuggestedQuestion | null): ChipSend => {
  const text = typed.trim();
  if (chip === null || !typed.startsWith(chip.label))
    return { prompt: text, label: null };
  const added = typed.slice(chip.label.length).trimEnd();
  const prompt = `${chip.prompt}${added}`.trim();
  return { prompt, label: text === prompt ? null : text };
};

/**
 * "What is…" → "what is…". An acronym such as "LDL cholesterol?" keeps its
 * case, and so does the word "I" ("I think…", "I've…").
 */
const lowerFirst = (text: string): string => {
  const second = text.charAt(1);
  if (text === "" || second !== second.toLowerCase() || /^I(?=[\s'’]|$)/u.test(text))
    return text;
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
};

/**
 * The subject a typed question is bound to: the thread's, else the chips',
 * else the one the page was opened for ("Ask about this subject"). The last
 * keeps that person when no chip names them: the suggestions are still loading,
 * could not be read, or are switched off.
 * Only in a synthetic chat; a personal question never gets the "For
 * synthetic subject" lead, whatever the suggestions route sent.
 */
export const leadSubject = (
  synthetic: boolean,
  threadSubjectRef: string | undefined,
  chipSubject: string | null,
  askedSubjectRef?: string,
): string | null =>
  synthetic ? (threadSubjectRef ?? chipSubject ?? askedSubjectRef ?? null) : null;

/**
 * A typed question in a synthetic chat is about the person on screen: the
 * subject the chips name on an empty thread, or the subject the thread's
 * earlier prompts named. Without this, "What is their latest HbA1c?" names
 * nobody, the model guesses or reads nothing, and the answer is withheld.
 * The prompt gets the same lead a chip's grounded prompt has; the bubble
 * still shows what was typed. A prompt that names a subject itself, or a
 * chat with no subject, is sent unchanged. Pure.
 */
export const bindToSubject = (send: ChipSend, subjectRef: string | null): ChipSend => {
  if (subjectRef === null || send.prompt === "" || SUBJECT_REF.test(send.prompt))
    return send;
  return {
    prompt: `For synthetic subject ${subjectRef}, ${lowerFirst(send.prompt)}`,
    label: send.label ?? send.prompt,
  };
};
