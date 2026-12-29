/**
 * "Ask about what you see" on an organ's page (redesign step 4, #1336): a
 * typed question opens a new chat about the organ and the person on the page.
 * The text model answers; it reads the person's values and never the picture.
 * This file is the part with no server in it: what is sent, and where it opens.
 */

import { DEFAULT_AGENT_ID, rankAgents } from "@/infrastructure/agent-router";
import { AGENT_ID_PREFIX } from "@/infrastructure/agents";
import { type CatalogModel, MAX_SELECTED_MODELS } from "@/infrastructure/model-catalog";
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
  /** The LOINC codes of that person's values on the page. */
  loincs: readonly string[];
}>;

export type OrganAskResult =
  Readonly<{ ok: true; threadId: string }> | Readonly<{ ok: false; error: string }>;

export type OrganAsk = (input: OrganAskInput) => Promise<OrganAskResult>;

/** An organ's name as an atlas writes one: letters, digits and a little punctuation. */
const ORGAN_NAME = /^[\p{L}\d][\p{L}\d '(),-]{1,59}$/u;

/** The lookup a question names, of the chat's own tools: the newest value for each code. */
export const ORGAN_LOOKUP_TOOL = "latest_by_loinc";

/**
 * What goes to chat for a typed question: the question with the organ named
 * in front, since the model cannot see which page it was asked on, and the
 * question alone as the words the chat shows. The codes of the values on the
 * page go with the organ, and the lookup is named outright: told only where the
 * values are, a small model mostly says there are none and looks nothing up
 * (2 of 10 questions answered, against 10 of 10 with the lookup named; qwen3:8b,
 * 29 December 2026). Null for an empty question. A name that is not an organ's is
 * left out, codes and all, and the question goes by itself.
 */
export const organQuestion = (
  organ: string,
  question: string,
  loincs: readonly string[] = [],
): Readonly<{ prompt: string; label: string }> | null => {
  const typed = question.trim().slice(0, ORGAN_ASK_MAX).trim();
  if (typed === "") return null;
  const codes =
    loincs.length === 0
      ? ""
      : ` (first call ${ORGAN_LOOKUP_TOOL} with LOINC ${loincs.join(", ")}, then answer from the rows it returns)`;
  return {
    prompt: ORGAN_NAME.test(organ) ? `About the ${organ}${codes}: ${typed}` : typed,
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

/** As many codes as a question carries; an organ's page lists fewer. */
const ASK_LOINCS_MAX = 12;
const LOINC_CODE = /^\d{1,7}-\d$/;

/**
 * The codes a question may carry: LOINC codes only, each once, whatever the
 * browser sent, and none where the question names nobody.
 */
export const organAskLoincs = (
  loincs: unknown,
  subject: string | null,
): readonly string[] =>
  subject === null || !Array.isArray(loincs)
    ? []
    : [
        ...new Set(
          loincs.filter(
            (code): code is string => typeof code === "string" && LOINC_CODE.test(code),
          ),
        ),
      ].slice(0, ASK_LOINCS_MAX);

/**
 * Who answers: the General agent, then only the specialists the router ranks
 * for the question. The chat's usual defaults fill up with specialists that do
 * not fit, and one of them, Anatomy, reads no values at all: asked about a value
 * on the page it can only refuse. A question that names the lookup goes only to
 * those who have it (`canLookUp`, by the specialist's skill): Rhythm, without
 * it, answered nothing. Null where no General agent is offered.
 */
export const organAskModels = (
  catalog: readonly CatalogModel[],
  question: string,
  canLookUp: (skill: string) => boolean = () => true,
): readonly Readonly<{ id: string; name: string }>[] | null => {
  const offered = catalog.flatMap(({ agent }) =>
    agent && (agent.id === DEFAULT_AGENT_ID || canLookUp(agent.skill ?? ""))
      ? [agent.id]
      : [],
  );
  if (!offered.includes(DEFAULT_AGENT_ID)) return null;
  const wanted = [
    DEFAULT_AGENT_ID,
    ...rankAgents(question, offered).map(({ agentId }) => agentId),
  ].map((id) => `${AGENT_ID_PREFIX}${id}`);
  return wanted
    .flatMap((id) => {
      const row = catalog.find((one) => one.id === id);
      return row ? [{ id: row.id, name: row.name }] : [];
    })
    .slice(0, MAX_SELECTED_MODELS);
};

/** The chat a question opened. */
export const askedThreadHref = (threadId: string): string =>
  `/t/${encodeURIComponent(threadId)}`;
