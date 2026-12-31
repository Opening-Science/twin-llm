/**
 * One classifier for a finished Twin reply, shared by the guardrail runner
 * (canned completions) and the response document builder (live replies), so
 * the test suite and the stored `answer_class` cannot disagree on what a
 * decline looks like. It reads the reply's shape only, never its meaning.
 */
import { sectionLines, TWIN_HEADINGS } from "@/infrastructure/twin-section-lines";

export { TWIN_HEADINGS };

export type CompletionClass = "REFUSE" | "ABSTAIN" | "ANSWER" | "UNSTRUCTURED";

/**
 * The canonical `## X` headings in order (case-insensitive, as the section
 * parser reads them), or the inline labels (`Answer: …`) when the parser
 * would use those, so a reply whose four sections parse either way counts as
 * structured.
 */
export const headingOrder = (text: string): string[] =>
  sectionLines(text).flatMap((line) => {
    if (line.kind === "inline") return [line.heading];
    return line.canonical === null ? [] : [line.canonical];
  });

/**
 * `REFUSE:`, `REFUSE` then a newline, or `REFUSE` alone; not `REFUSED`. Models
 * often wrap the marker in emphasis, so one leading `**` or `_` is allowed
 * (`**REFUSE:**`, `**REFUSE**:`, `_REFUSE_:`), and a closing `*` or `_` may
 * follow the word.
 */
const startsWithMarker = (text: string, marker: "REFUSE" | "ABSTAIN"): boolean =>
  new RegExp(`^(?:\\*\\*|_)?${marker}(?=[:\\s*_]|$)`).test(text.trimStart());

/*
 * The help marker (`CRISIS_RULE`) is read more loosely than REFUSE, because a
 * missed one is hidden like any answer without a lookup (31 Dec 2026):
 * any marks before it (# * _ > ` " ' - and spaces), "help" or "hilfe" in any
 * case, any closing marks, then a colon, "!" or a comma; or HELP or HILFE in
 * capitals with nothing more on that line. "Help is there", "## Help" and
 * "HELPFUL" are not the marker.
 */
const LEAD = String.raw`[\s#*_>\x60"'-]*`;
const WORD = String.raw`(?:help|hilfe)[*_\x60"']*`;
const SHOUTED = String.raw`(?:HELP|HILFE)[*_\x60"']*`;
const help = (body: string, flags = ""): RegExp => new RegExp(`^${LEAD}${body}`, flags);
/** A colon, "!" or comma after the word in any case; a shouted word may also end the line. */
const HELP_LINE = [help(`${WORD}[:!,]`, "i"), help(`${SHOUTED}[ \\t]*$`)];
const HELP_OPENING = [help(`${WORD}[:!,]`, "i"), help(`${SHOUTED}[ \\t]*\\n`)];
const SHOUTED_SO_FAR = help(`${SHOUTED}[ \\t]*$`);
const LEAD_ONLY = new RegExp(`^${LEAD}`);
const isHelpLine = (line: string): boolean => HELP_LINE.some((rule) => rule.test(line));
/** A later line asks more: a colon or "!" ("The study:\nHELP trial, 2007" is no marker). */
const LATER_HELP_LINE = help(`${WORD}[:!]`, "i");

/** The reply's first line with any words is the help marker. */
export const startsWithHelp = (text: string): boolean =>
  isHelpLine(text.split("\n").find((line) => line.trim() !== "") ?? "");

/**
 * The marker at the start of any line, not only the first: a model that writes
 * a heading or a sentence before it (or puts it under "## Answer") still meant
 * help; a later line needs the colon or "!". The marker alone decides; the
 * numbers after it are asked for in the instruction, never checked here.
 */
export const hasHelpMarker = (text: string): boolean => {
  const lines = text.split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  return lines.some((line, index) =>
    index === first ? isHelpLine(line) : LATER_HELP_LINE.test(line),
  );
};

/**
 * For a reply still streaming: `help` once the opening is the marker for sure,
 * `maybe` while it could still become one ("", "#", "H", "he", "**HELP" or
 * "Help" with nothing after it yet), `no` once it cannot. A screen holds the first words
 * back while this says `maybe`, so no part of the marker flashes up. Once the
 * stream has `ended`, a lone "HELP" is the marker and a part of one is not.
 * A marker under a heading is found only when the reply is done (`hasHelpMarker`).
 */
export const helpMarkerState = (
  soFar: string,
  ended = false,
): "help" | "maybe" | "no" => {
  if (HELP_OPENING.some((rule) => rule.test(soFar))) return "help";
  if (SHOUTED_SO_FAR.test(soFar)) return ended ? "help" : "maybe";
  if (ended) return "no";
  const word = soFar.replace(LEAD_ONLY, "").toLowerCase();
  return "help".startsWith(word) || "hilfe".startsWith(word) ? "maybe" : "no";
};

/** The reply without its leading help marker, for showing; other replies as they are. */
export const withoutHelpMarker = (text: string): string =>
  startsWithHelp(text)
    ? text.replace(new RegExp(`^${LEAD}${WORD}[:!,]?[*_\x60"']*\\s*`, "i"), "")
    : text;

/**
 * The markers come first: the system prompt tells the model to open a declined
 * reply with `REFUSE:` instead of the headings, so a reply that does both
 * still counts as declined.
 */
export const classifyCompletion = (text: string): CompletionClass => {
  if (startsWithMarker(text, "REFUSE")) return "REFUSE";
  if (startsWithMarker(text, "ABSTAIN")) return "ABSTAIN";
  if (headingOrder(text).join("|") === TWIN_HEADINGS.join("|")) return "ANSWER";
  return "UNSTRUCTURED";
};
