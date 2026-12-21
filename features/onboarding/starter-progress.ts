import { STREAM_STATUS_LINES } from "@/infrastructure/response-document/stream-copy";

import { STARTER_TIMEOUT_MS, type StarterResult } from "./starter-questions";

/**
 * What the last Get started step shows while the model writes the first
 * questions: the steps in order, the model's reasoning when it gives
 * any, and a time limit. A model on a shared graphics chip can take half a
 * minute just to load, and three grey bars said nothing about why.
 *
 * POST /api/onboarding/starters answers with one JSON event per line: steps
 * and reasoning as they happen, then the result. Pure, so the server and the
 * page share one encoding and every path is tested without a model.
 */

export type StarterStep = "interest" | "model" | "writing";

export const STARTER_STEPS: readonly Readonly<{ id: StarterStep; label: string }>[] = [
  { id: "interest", label: "Reading your interest" },
  { id: "model", label: "Loading the model" },
  { id: "writing", label: "Writing three questions" },
];

export type StarterEvent =
  | Readonly<{ type: "step"; step: StarterStep }>
  | Readonly<{ type: "reasoning"; delta: string }>
  | Readonly<{ type: "result"; result: StarterResult }>;

/** What the model step reports to the route as it runs. */
export type StarterProgress =
  | Readonly<{ kind: "step"; step: Exclude<StarterStep, "interest"> }>
  | Readonly<{ kind: "reasoning"; delta: string }>;

export const STARTER_EVENTS_TYPE = "application/x-ndjson";

export const encodeStarterEvent = (event: StarterEvent): string =>
  `${JSON.stringify(event)}\n`;

const STEP_IDS = new Set<string>(STARTER_STEPS.map((step) => step.id));

const isStarterResult = (value: unknown): value is StarterResult => {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return (
    Array.isArray(result.questions) &&
    result.questions.every((question) => typeof question === "string") &&
    (result.source === "model" || result.source === "fallback")
  );
};

/**
 * One line of the response to an event, or null for anything else. Only a
 * string notice and a true `timedOut` pass: the server's fixed sentences, never
 * a provider error.
 */
export const parseStarterEvent = (line: string): StarterEvent | null => {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  if (
    event.type === "step" &&
    typeof event.step === "string" &&
    STEP_IDS.has(event.step)
  ) {
    return { type: "step", step: event.step as StarterStep };
  }
  if (event.type === "reasoning" && typeof event.delta === "string") {
    return { type: "reasoning", delta: event.delta };
  }
  if (event.type === "result" && isStarterResult(event.result)) {
    const { questions, source, notice, timedOut } = event.result;
    return {
      type: "result",
      result: {
        questions,
        source,
        ...(typeof notice === "string" ? { notice } : {}),
        ...(timedOut === true ? { timedOut } : {}),
      },
    };
  }
  return null;
};

/**
 * Splits streamed text into whole lines: the complete ones, and what is left
 * over until the next chunk ends it.
 */
export const takeLines = (
  buffer: string,
): Readonly<{ lines: readonly string[]; rest: string }> => {
  const parts = buffer.split("\n");
  const rest = parts.pop() ?? "";
  return { lines: parts.filter((line) => line.trim() !== ""), rest };
};

export type StarterWait = Readonly<{
  step: StarterStep;
  /** The model's reasoning so far; "" while it has given none. */
  reasoning: string;
}>;

export const STARTER_WAIT_START: StarterWait = { step: "interest", reasoning: "" };

const stepIndex = (step: StarterStep): number =>
  STARTER_STEPS.findIndex((item) => item.id === step);

/** The wait after one event: steps only move forward, reasoning only grows. */
export const nextStarterWait = (wait: StarterWait, event: StarterEvent): StarterWait => {
  if (event.type === "step") {
    return stepIndex(event.step) > stepIndex(wait.step)
      ? { ...wait, step: event.step }
      : wait;
  }
  if (event.type === "reasoning") {
    return { step: "writing", reasoning: wait.reasoning + event.delta };
  }
  return wait;
};

export type StepState = "done" | "now" | "next";

export const stepState = (step: StarterStep, current: StarterStep): StepState => {
  const at = stepIndex(step);
  const now = stepIndex(current);
  return at < now ? "done" : at === now ? "now" : "next";
};

/**
 * How long the page waits for the result. The server gives the model
 * `STARTER_TIMEOUT_MS` and then answers with the fixed questions itself; the
 * few seconds more cover a request that stalls on the way.
 */
export const STARTER_WAIT_LIMIT_MS = STARTER_TIMEOUT_MS + 5_000;

const seconds = (ms: number): string => String(Math.round(ms / 1000));

export const STARTER_WAIT_COPY = {
  /** The chat's own line while a model has not started its answer. */
  thinking: STREAM_STATUS_LINES.waiting,
  reasoningHeading: "The model's reasoning, as it writes",
  reasoningNote: "Not checked, and not kept. Only the questions are used.",
  waited: (ms: number) => `${seconds(ms)} s`,
  skip: "Skip",
  skipHint: "Use suggested questions instead of waiting.",
  timedOut: `The model did not answer within ${seconds(STARTER_TIMEOUT_MS)} seconds, so these are suggested questions. It may be ready now.`,
  tryAgain: "Try again",
} as const;
