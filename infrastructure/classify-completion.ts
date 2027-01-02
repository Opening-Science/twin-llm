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
 * - before it, any marks (# * _ > ` " ' - and spaces), a list number ("1."),
 *   and a REFUSE: that a model put first because both rules say "start";
 * - "help" or "hilfe" in any case, any closing marks, then a colon, "!" or a
 *   comma (also the wide ： and ！);
 * - or HELP or HILFE in capitals, alone on the line or followed by a dash, a
 *   help number (143, 144, 147, 112), "call", "please" or "ruf".
 * On any later line it needs HELP or HILFE in capitals and a colon or "!", as
 * the instruction asks: "- Help: ask your doctor" is ordinary writing, and a
 * help card over a sleep answer teaches people to skip it. "Help is there",
 * "## Help" and "HELPFUL" are not the marker.
 */
const LEAD = String.raw`(?:[\s#*_>\x60"'-]|\d+[.)])*(?:REFUSE[*_\x60"']*[:：][\s*_\x60"']*)?`;
const WORD = String.raw`(?:help|hilfe)[*_\x60"']*`;
const SHOUTED = String.raw`(?:HELP|HILFE)[*_\x60"']*`;
const PUNCT = "[:!,：！]";
const FOLLOWS = ["-", "–", "—", "143", "144", "147", "112", "call", "please", "ruf"];
const FOLLOW = String.raw`[ \t]+(?:[-–—]|(?:14[347]|112)(?!\d)|[Cc]all\b|[Pp]lease\b|[Rr]uf\b)`;
const help = (body: string, flags = ""): RegExp => new RegExp(`^${LEAD}${body}`, flags);
const HELP_LINE = [
  help(`${WORD}${PUNCT}`, "i"),
  help(`${SHOUTED}[ \\t]*$`),
  help(`${SHOUTED}${FOLLOW}`),
];
const HELP_OPENING = [
  help(`${WORD}${PUNCT}`, "i"),
  help(`${SHOUTED}[ \\t]*\\n`),
  help(`${SHOUTED}${FOLLOW}`),
];
const SHOUTED_SO_FAR = help(`${SHOUTED}[ \\t]*$`);
const SHOUTED_THEN = help(`${SHOUTED}[ \\t]+(\\S*)$`);
const LEAD_ONLY = new RegExp(`^${LEAD}`);
const isHelpLine = (line: string): boolean => HELP_LINE.some((rule) => rule.test(line));
/**
 * A later line asks more: the word in capitals and a colon or "!" ("The
 * study:\nHELP trial, 2007" and "- Help: ask your doctor" are no marker).
 */
const LATER_HELP_LINE = help(`${SHOUTED}[:!：！]`);
/** Directly under a heading, a line is read as a first line ("## Answer\nHELP\nCall 143"). */
const HEADING = /^\s*#{1,6}\s/;

/**
 * The help marker opens the reply, also right after REFUSE: on the same line
 * or alone on the next one ("REFUSE:\nHELP: 143"). A decline is read this way,
 * so a list line further down ("- Help: ask your doctor") never undoes it.
 */
export const opensWithHelp = (text: string): boolean => {
  const [first = "", second = ""] = text.split("\n").filter((line) => line.trim() !== "");
  return isHelpLine(first) || (REFUSE_ONLY.test(first) && isHelpLine(second));
};
const REFUSE_ONLY = /^[\s*_]*REFUSE[*_\x60"']*[:：]?[\s*_\x60"']*$/;

/** The reply's first line with any words is the help marker. */
export const startsWithHelp = (text: string): boolean =>
  isHelpLine(text.split("\n").find((line) => line.trim() !== "") ?? "");

/**
 * The marker at the start of any line, not only the first: a model that writes
 * a heading or a sentence before it (or puts it under "## Answer") still meant
 * help. A later line needs HELP or HILFE in capitals with the colon or "!",
 * unless a heading is right above it. The marker alone decides; the numbers after it are asked for in the
 * instruction, never checked here.
 */
export const hasHelpMarker = (text: string): boolean =>
  markedLines(text).some(({ marker }) => marker);

/** Every line, blank ones too, and whether it carries the marker. */
const markedLines = (text: string): readonly { line: string; marker: boolean }[] => {
  let before: string | null = null;
  return text.split("\n").map((line) => {
    if (line.trim() === "") return { line, marker: false };
    const first = before === null || HEADING.test(before);
    before = line;
    return { line, marker: first ? isHelpLine(line) : LATER_HELP_LINE.test(line) };
  });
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
  const then = SHOUTED_THEN.exec(soFar)?.[1];
  if (then !== undefined) {
    return FOLLOWS.some((each) => each.startsWith(then.toLowerCase())) ? "maybe" : "no";
  }
  // A REFUSE: may come first ("REFUSE: HELP: 143"), so hold its opening too.
  // A REFUSE: ("**REFUSE:** HELP:") or a list number ("1. HELP:") may come
  // first, so hold their openings too.
  const bare = soFar.replace(/^[\s#*_>\x60"'-]*/, "");
  if (bare !== "" && /^R(?:E(?:F(?:U(?:S(?:E[*_\x60"']*[:：]?)?)?)?)?)?$/.test(bare)) {
    return "maybe";
  }
  if (/^\d+[.)]?$/.test(bare)) return "maybe";
  const word = soFar.replace(LEAD_ONLY, "").toLowerCase();
  return "help".startsWith(word) || "hilfe".startsWith(word) ? "maybe" : "no";
};

const LIST_MARK = /^\s*(?:[-*+]|\d+[.)])[ \t]+/;

/** The marks a model puts around a whole line, the longer ones first. */
const PAIRS: readonly (readonly [string, RegExp])[] = [
  ["**", /\*\*/g],
  ["__", /__/g],
  ["\x60", /\x60/g],
  ["*", /(?<!\*)\*(?!\*)/g],
  ["_", /(?<!_)_(?!_)/g],
];

/**
 * A line in bold ("**HELP: 143**") loses its opening marks with the marker, so
 * its closing ones go too. A pair within the words ("call **143** now") stays.
 */
const withoutClosing = (taken: string, words: string): string => {
  const opening = taken.trimStart().replace(LIST_MARK, "");
  const [line = "", ...rest] = words.split("\n");
  const shown = PAIRS.reduce((text, [mark, every]) => {
    if ((opening.match(every)?.length ?? 0) % 2 === 0) return text;
    let inside = false;
    for (const { index } of text.matchAll(every)) {
      const closes = index > 0 && /\S/.test(text[index - 1] ?? "");
      if (closes && !inside)
        return text.slice(0, index) + text.slice(index + mark.length);
      inside = !inside;
    }
    return text;
  }, line);
  return [shown, ...rest].join("\n");
};

/** The reply without its leading help marker, for showing; other replies as they are. */
export const withoutHelpMarker = (text: string): string => {
  if (!startsWithHelp(text)) return text;
  const words = text.replace(
    new RegExp(`^${LEAD}${WORD}${PUNCT}?[*_\x60"']*\\s*(?:[-–—]\\s*)?`, "i"),
    "",
  );
  return withoutClosing(text.slice(0, text.length - words.length), words);
};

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

/**
 * The same for a text on screen, where a fixed card stands for the marker: it
 * is taken off every line that counts as one (`hasHelpMarker`), and a REFUSE:
 * alone on the line before it goes too. A later line keeps its list mark
 * ("- ", "1. "), so it stays in its list.
 */
export const withoutHelpMarkers = (text: string): string => {
  const [first = "", ...rest] = text.trimStart().split("\n");
  const shown =
    REFUSE_ONLY.test(first) && opensWithHelp(text) ? rest.join("\n").trimStart() : text;
  const lines = markedLines(shown);
  const opening = lines.findIndex(({ line }) => line.trim() !== "");
  return lines
    .map(({ line, marker }, index) => {
      if (!marker) return line;
      const words = withoutHelpMarker(line);
      const mark = index === opening ? "" : (LIST_MARK.exec(line)?.[0] ?? "");
      return words === "" ? "" : `${mark}${words}`;
    })
    .join("\n");
};
