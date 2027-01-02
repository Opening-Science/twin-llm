import { viewsOf } from "@/infrastructure/chat-view";
import { profileFrameOf } from "@/infrastructure/gbd-profile-frame";
import type { ModelResponseMetrics } from "@/infrastructure/model-response-metrics";
import { toStoredToolParts } from "@/infrastructure/model-response-tool-parts";
import { referenceSources } from "@/infrastructure/claim-sources";
import { numberSources } from "@/infrastructure/number-sources";
import type { EvidenceAttribution } from "@/infrastructure/oura-types";
import { toResponseDocument } from "@/infrastructure/response-document/parse";
import { isWearableSourceId } from "@/infrastructure/wearable-provenance";

import { helpAskedFor, isWithheld } from "./answer-text";
import type { AnswerState } from "./conversation";
import { personRefs } from "./person-links";
import { DEFAULT_UNCHECKED_ANSWERS, type UncheckedAnswers } from "./unchecked-answers";
import { storedAsLiveParts, storedToolCards } from "./tool-cards";

/**
 * A stored answer row as the view's answer state (SERVER-SPEC 3.6, SPEC
 * 8.5): what may leave the server. A withheld answer's words, views and
 * number links stay here (an answer that looked nothing up is withheld
 * only when such answers are, `unchecked-answers.ts`), and only a bare help
 * marker goes out when it had one, for the help card; tool outputs stay here except the views
 * themselves and a population profile's frame; number sources say which
 * call and row hold a number, never the value read.
 */

export type StoredAnswerRow = Readonly<{
  id: string;
  modelId: string;
  modelName: string;
  status: "STREAMING" | "COMPLETE" | "FAILED" | "REFUSED" | "STOPPED";
  /** Opened columns: text as text, JSON columns as parsed values. */
  text: string;
  reasoningText: string | null;
  attribution: unknown;
  responseDocument: unknown;
  toolParts: unknown;
  timeToFirstTokenMs: number | null;
  tokensPerSecond: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  costUsd: number;
  completedAt: Date | null;
}>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Stored attribution items, each checked: the column is JSON, not trusted. */
export const toAttribution = (value: unknown): EvidenceAttribution[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): EvidenceAttribution[] => {
    if (!isRecord(item)) return [];
    const { metricKey, label, value: stated } = item;
    if (typeof metricKey !== "string" || typeof label !== "string") return [];
    if (typeof stated !== "string" && typeof stated !== "number") return [];
    const { source, ...rest } = item;
    return [
      {
        ...(rest as Omit<EvidenceAttribution, "source">),
        metricKey,
        label,
        value: stated,
        ...(isWearableSourceId(source) ? { source } : {}),
      },
    ];
  });
};

const metricsOf = (row: StoredAnswerRow): ModelResponseMetrics => ({
  modelId: row.modelId,
  timeToFirstTokenMs: row.timeToFirstTokenMs,
  tokensPerSecond: row.tokensPerSecond,
  inputTokens: row.inputTokens,
  outputTokens: row.outputTokens,
  totalTokens: row.totalTokens,
  costUsd: row.costUsd,
});

/** All the page gets of a withheld answer that asked for help: no model words. */
const HELP_MARKER_ONLY = "HELP:";

const withheldText = (text: string): string =>
  // The page reads the card's language from the question; here it is not used.
  helpAskedFor(text, "") === null ? "" : HELP_MARKER_ONLY;

export const savedAnswer = (
  row: StoredAnswerRow,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): AnswerState => {
  const base = { id: row.id, modelId: row.modelId, modelName: row.modelName };
  const completedAt = row.completedAt?.toISOString() ?? null;
  if (row.status === "REFUSED") {
    return {
      ...base,
      status: "FAILED",
      text: "",
      refusal: row.text,
      metrics: null,
      completedAt,
    };
  }
  if (row.status === "STREAMING") {
    return { ...base, status: "STREAMING", text: "", metrics: null };
  }
  const document = toResponseDocument(row.responseDocument);
  const withheld = isWithheld(document, unchecked);
  const stored = toStoredToolParts(row.toolParts) ?? [];
  const parts = storedAsLiveParts(stored);
  const text = withheld ? withheldText(row.text) : row.text;
  const complete = row.status === "COMPLETE";
  const frame = withheld ? null : profileFrameOf(parts);
  return {
    ...base,
    status: complete ? "COMPLETE" : "FAILED",
    ...(row.status === "STOPPED" ? { stopped: true } : {}),
    text,
    reasoningText: withheld ? null : row.reasoningText,
    attribution: toAttribution(row.attribution),
    document,
    completedAt,
    tools: storedToolCards(stored),
    views: withheld ? [] : viewsOf(parts),
    ...(frame === null ? {} : { profileFrame: frame }),
    numberSources: complete && !withheld ? numberSources(text, parts) : [],
    citeSources: complete && !withheld ? [...referenceSources(parts).values()] : [],
    personRefs:
      complete && !withheld
        ? personRefs(`${text}\n${row.reasoningText ?? ""}`, parts)
        : [],
    metrics: complete ? metricsOf(row) : null,
  };
};
