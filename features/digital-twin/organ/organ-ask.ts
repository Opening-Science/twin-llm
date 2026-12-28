/**
 * "Ask about what you see" on an organ's page (redesign step 4, #1336): a
 * typed question opens a new chat about the organ and the person on the page.
 * The text model answers; it reads the person's values and never the picture.
 * This file is the part with no server in it: what is sent, and where it opens.
 */

import { subjectRefParam } from "@/infrastructure/shell-links";

/** As long as a starter question on /start may be. */
export const ORGAN_ASK_MAX = 2000;

/** What the box hands to the server. */
export type OrganAskInput = Readonly<{
  question: string;
  /** The organ as the page names it, in lower case: "right kidney". */
  organ: string;
  /** The synthetic person whose values the page shows; null where it shows nobody's. */
  subjectRef: string | null;
}>;

export type OrganAskResult =
  Readonly<{ ok: true; threadId: string }> | Readonly<{ ok: false; error: string }>;

export type OrganAsk = (input: OrganAskInput) => Promise<OrganAskResult>;

/** An organ's name as an atlas writes one: letters, digits and a little punctuation. */
const ORGAN_NAME = /^[\p{L}\d][\p{L}\d '(),-]{1,59}$/u;

/**
 * What goes to chat for a typed question: the question with the organ named
 * in front, since the model cannot see which page it was asked on, and the
 * question alone as the words the chat shows. Null for an empty question. A
 * name that is not an organ's is left out and the question goes by itself.
 */
export const organQuestion = (
  organ: string,
  question: string,
): Readonly<{ prompt: string; label: string }> | null => {
  const typed = question.trim().slice(0, ORGAN_ASK_MAX).trim();
  if (typed === "") return null;
  return {
    prompt: ORGAN_NAME.test(organ) ? `About the ${organ}: ${typed}` : typed,
    label: typed,
  };
};

/**
 * Who a question may name: the synthetic person the page showed, and nobody
 * on a person's own install, whatever the browser sent. A reference of the
 * wrong form names nobody either.
 */
export const organAskSubject = (subjectRef: unknown, personal: boolean): string | null =>
  personal || typeof subjectRef !== "string"
    ? null
    : (subjectRefParam(subjectRef) ?? null);

/** The chat a question opened. */
export const askedThreadHref = (threadId: string): string =>
  `/t/${encodeURIComponent(threadId)}`;
