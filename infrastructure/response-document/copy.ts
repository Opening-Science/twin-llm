import type { NextStep, UncertaintyLevel, UncertaintyReason } from "./document-v1";

export const UNVERIFIED_NARRATION = "Model's words, not checked";
export const ABSTAIN_BANNER =
  "This answer is hidden because TwinLLM found no data or source behind it.";
export const GUIDELINE_HEADING = "Guideline references";
export const GUIDELINE_ATTRIBUTION_LINE =
  "Published guideline passage as reference material, not a statement about this person.";
export const KNOWLEDGE_HEADING = "OpenTwin knowledge";

/** The turn's UI context (#47), as the model was given it. */
export const UI_CONTEXT_HEADING = "On screen when asked";
export const UI_CONTEXT_NOTE =
  "Sent to the model as a short block and recorded in the audit chain. It holds no values.";
export const KNOWLEDGE_ATTRIBUTION_LINE =
  "OpenTwin knowledge notes, Open Science Foundation, CC BY 4.0. They describe TwinLLM itself, not this person.";
export const LITERATURE_HEADING = "Literature";
export const GBD_HEADING = "Population context";
export const LITERATURE_ATTRIBUTION_LINE =
  "Open-access articles from PubMed Central (NLM), each under its own licence. Reference material, not a statement about this person.";
export const GUIDELINE_ONLY_BANNER =
  "This answer uses published guidelines only, not your data.";
/** Plain sentence for `interpretation.kind = "unrenderable"`; the reason code is never shown. */
export const INTERPRETATION_UNAVAILABLE =
  "No structured interpretation is available for this answer.";

export const toolCallCountLine = (count: number): string =>
  count === 1
    ? "1 data lookup recorded for this answer."
    : `${count} data lookups recorded for this answer.`;

/** Count only: the invented key strings are kept in the document, not shown. */
export const hallucinatedKeysLine = (count: number): string =>
  count === 1
    ? "The model cited 1 key that was not in its context."
    : `The model cited ${count} keys that were not in its context.`;

/** What TwinLLM does not do, as the banner and an exported thread say it. */
export const DECLINED_SENTENCE =
  "TwinLLM doesn't diagnose, or decide about treatment, doses or medicines.";
/** Shown instead of the abstain or guideline banner when the model declined. */
export const DECLINED_BANNER = `${DECLINED_SENTENCE} A doctor can help with that.`;

/** Level only; `unknown` (a document saved before v1.1) shows no line. */
export const uncertaintyLevelLine = (
  level: Exclude<UncertaintyLevel, "unknown">,
): string => `Uncertainty: ${level} (based on the data behind this answer).`;

/** One plain sentence per reason; the codes themselves are never shown. */
export const UNCERTAINTY_REASON_LINES: Readonly<Record<UncertaintyReason, string>> = {
  no_personal_data: "No person-level data was used.",
  guideline_only: "Only published guidelines support this answer.",
  population_only: "Only population figures support this answer.",
  knowledge_only: "Only OpenTwin notes about TwinLLM itself support this answer.",
  literature_only: "Only published articles support this answer.",
  literature_not_found:
    "The guideline library had no passage on this question, so the literature here does not cover it.",
  hallucinated_keys: "Some cited keys were not in the model's context.",
  tool_returned_no_rows: "A data lookup returned no rows.",
  no_model_statement: "The model wrote no uncertainty statement.",
  declined: "The request was declined.",
};

/** `none` has no sentence: there is nothing to suggest. */
export const NEXT_STEP_LINES: Readonly<Record<NextStep, string | null>> = {
  none: null,
  more_data: "A firmer answer needs more data than this one had.",
  connect_wearable: "Connect and sync a wearable so answers can use your own data.",
  consult_clinician: "A clinician is the right person to ask about this.",
};
