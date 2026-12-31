import {
  hasHelpMarker,
  helpMarkerState,
  opensWithHelp,
  withoutHelpMarkers,
} from "@/infrastructure/classify-completion";
import { type Help, helpLanguage } from "@/infrastructure/crisis-check";
import {
  hasCanonicalHeading,
  parseTwinAnswer,
  sectionSpans,
} from "@/infrastructure/parse-twin-answer";
import type { ResponseDocumentV1 } from "@/infrastructure/response-document/document-v1";
import { splitThinking } from "@/infrastructure/think-block";

import { DEFAULT_UNCHECKED_ANSWERS, type UncheckedAnswers } from "./unchecked-answers";

/**
 * Which part of a reply a column shows (SPEC 2.4, 2.5, 5.1). Pure.
 *
 * While an answer streams only its Answer section is ever on screen: the
 * model's Reasoning and Evidence Used scaffolding, a leaked thinking block and
 * a decline marker never are. Until the Answer section starts the column says
 * what the model is doing instead.
 */

export type StreamingView =
  | Readonly<{ kind: "waiting" }>
  | Readonly<{ kind: "preparing" }>
  | Readonly<{ kind: "answer"; text: string }>;

const LABELS = ["reasoning:", "evidence used:", "answer:", "uncertainty:"] as const;

const DECLINE_MARKER = "REFUSE";

/**
 * A last line still arriving that could turn out to be a section heading: a
 * `#` or emphasis opener, or the start of an inline label ("Unc",
 * "_Uncertainty", "Uncertainty:").
 */
export const mayBecomeHeading = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed === "") return false;
  if (/^[#*_]/.test(trimmed)) return true;
  const bare = trimmed.replace(/\s+/g, " ").toLowerCase();
  return LABELS.some((label) => label.startsWith(bare) || bare === label);
};

/**
 * Stands between that card and all that follows, so that a note such as "its
 * numbers may be invented" is never read as being about the help numbers.
 */
export const OWN_ANSWER_HEADING = "What the model wrote";

const OPENED_THINKING = /^\s*<think>/i;

/**
 * Some models write their thinking without an opening tag, so a marker drafted
 * in it has already brought up the card when the closing tag comes. The card
 * then stays until the answer's first words, after any headings, show whether
 * they are the marker: the numbers never vanish for a moment.
 */
const stillCarried = (thinking: string | null, text: string): boolean =>
  thinking !== null &&
  hasHelpMarker(thinking) &&
  helpMarkerState(text.replace(/^(?:\s*#{1,6}[^\n]*(?:\n|$))+/, "")) !== "no";

/**
 * The help card a reply asks for with its help marker, in the language of the
 * question; null for any other reply. The marker says that someone needs help,
 * not why. While the reply streams, a line counts once it is finished, or once
 * the opening is the marker for sure.
 */
export const helpAskedFor = (
  reply: string,
  prompt: string,
  streaming = false,
): Help | null => {
  const { thinking, text } = splitThinking(reply);
  const lines = streaming ? text.slice(0, text.lastIndexOf("\n") + 1) : text;
  const asked =
    helpMarkerState(text, !streaming) === "help" ||
    hasHelpMarker(lines) ||
    opensWithHelp(lines) ||
    (streaming && !OPENED_THINKING.test(reply) && stillCarried(thinking, text));
  return asked ? { kind: "general", language: helpLanguage(prompt) } : null;
};

/** The text with a last, unfinished line held back when it may become a heading. */
const withoutPendingHeading = (text: string): string => {
  const cut = text.lastIndexOf("\n");
  const last = text.slice(cut + 1);
  return mayBecomeHeading(last) ? text.slice(0, cut + 1) : text;
};

/** The text with a last line held back while it may become the help marker. */
const withoutPendingMarker = (text: string): string => {
  const cut = text.lastIndexOf("\n");
  return helpMarkerState(text.slice(cut + 1)) === "maybe" ? text.slice(0, cut + 1) : text;
};

/** The reply opens (or may yet open) with the decline marker. */
const opensWithDecline = (text: string): boolean => {
  const trimmed = text.trimStart().replace(/^(?:\*\*|_)/, "");
  if (trimmed.startsWith(DECLINE_MARKER)) {
    return !/^REFUSED/.test(trimmed);
  }
  return trimmed !== "" && DECLINE_MARKER.startsWith(trimmed.trimEnd());
};

/**
 * What a streaming column shows for the text so far. `settled` drops the
 * hold-back of a last line, for text that will not grow any more (a stopped
 * answer).
 */
export const streamingView = (reply: string, settled = false): StreamingView => {
  const { text } = splitThinking(reply);
  if (text.trim() === "") return { kind: "waiting" };
  if (opensWithDecline(text)) return { kind: "preparing" };
  const visible = settled ? text : withoutPendingHeading(text);
  const spans = sectionSpans(visible);
  const answer = spans.answer;
  if (answer === undefined) return { kind: "preparing" };
  // With canonical headings, only the canonical Answer heading starts it: a
  // bold "Summary" inside the reasoning must not stand in for it.
  if (hasCanonicalHeading(visible) && !answer.canonical) return { kind: "preparing" };
  const written = visible.slice(answer.bodyStart, answer.end).trim();
  // No part of the help marker flashes up; the card stands in its place.
  const body = withoutHelpMarkers(
    settled ? written : withoutPendingMarker(written),
  ).trim();
  return body === "" ? { kind: "preparing" } : { kind: "answer", text: body };
};

/** The Answer section written so far of a stopped answer; "" when none was. */
export const stoppedAnswerText = (reply: string): string => {
  const view = streamingView(reply, true);
  return view.kind === "answer" ? view.text : "";
};

export type FinishedAnswer = Readonly<{
  /** The Answer section when the reply is structured, else the whole reply. */
  answer: string;
  uncertainty: string | null;
}>;

/** The text a finished column shows: never a thinking block or the scaffolding. */
export const finishedAnswer = (reply: string): FinishedAnswer => {
  const parsed = parseTwinAnswer(reply, null);
  return {
    answer: withoutHelpMarkers(parsed.answerText).trim(),
    uncertainty: parsed.uncertaintyText,
  };
};

type WithholdFacts = Pick<ResponseDocumentV1, "abstained" | "answer_class">;

/** The model declined a decision about health, whatever the setting. */
export const isDeclined = (document: WithholdFacts | null | undefined): boolean =>
  document?.answer_class === "declined_decision_support";

/**
 * The document withholds the answer: it declined decision support, or it
 * abstained and answers without a source are withheld (the default).
 */
export const isWithheld = (
  document: WithholdFacts | null | undefined,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): boolean =>
  document !== null &&
  document !== undefined &&
  (isDeclined(document) || (document.abstained && unchecked === "withhold"));

/**
 * The answer is shown with the not-checked note: it abstained, was not a
 * decline, and answers without a source are shown.
 */
export const isUnchecked = (
  document: WithholdFacts | null | undefined,
  unchecked: UncheckedAnswers,
): boolean =>
  unchecked === "show" &&
  document !== null &&
  document !== undefined &&
  document.abstained &&
  !isDeclined(document);

/** The muted line of a finished answer with nothing to show. */
export const silentAnswerLine = (lookups: number): string =>
  lookups === 0
    ? "This model wrote no answer."
    : lookups === 1
      ? "This model ran 1 lookup and wrote no answer. The step above shows what it returned."
      : `This model ran ${String(lookups)} lookups and wrote no answer. The steps above show what they returned.`;
