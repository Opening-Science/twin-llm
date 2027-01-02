/**
 * A reply's text across its steps (the words before a lookup, then the words
 * after it), joined the same way on the server, in the browser and in what is
 * stored. A step that begins where the last one ended without a line break
 * starts on a new line, so the help marker (`CRISIS_RULE`) at the start of a
 * step is still at the start of a line: "Let me check." then "HELP: 143" reads
 * as two lines, never "Let me check.HELP: 143". A step without words adds
 * nothing. In Markdown the added line break is a soft one, so the words look
 * the same.
 */
export const joinStepTexts = (texts: readonly string[]): string =>
  texts.reduce(
    (joined, text) =>
      joined === "" || text === "" || joined.endsWith("\n")
        ? joined + text
        : `${joined}\n${text}`,
    "",
  );

/**
 * What to put in front of the next piece of text while a reply streams, when
 * `newStep` says a step has ended since the last piece: the same line break
 * `joinStepTexts` adds.
 */
export const stepBreak = (soFar: string, newStep: boolean): string =>
  newStep && soFar !== "" && !soFar.endsWith("\n") ? "\n" : "";
