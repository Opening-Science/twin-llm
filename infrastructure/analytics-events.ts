import "server-only";

import { dataMode } from "./data-mode";
import { telemetryDisclosure } from "./disclosure-ledger";
import { recordDisclosure } from "./disclosure-ledger-runtime";
import { posthogServer } from "./posthog";
import { usageStatisticsAllowed } from "./usage-statistics";

/**
 * Product funnel events: a prompt goes out and each model answers or fails.
 * The properties are ids, counts and statuses, never prompt
 * or answer text. Model-call metrics are a separate event, built in
 * `features/chat/generation-analytics.ts`.
 *
 * Every function is a no-op without a PostHog key. The sink is a parameter so
 * tests can collect events without a client.
 *
 * The person's "Usage statistics" switch is asked first: off, or not
 * readable, means no ledger row and no event. Then each event is written to
 * the disclosure ledger (#140) before it is captured; an event whose row
 * cannot be written is dropped.
 */
export type FunnelEvent = Readonly<{
  distinctId: string;
  event: "prompt_sent" | "model_answered";
  properties: Readonly<Record<string, string | number | readonly string[]>>;
}>;

export type FunnelSink = (event: FunnelEvent) => void;

export type FunnelPorts = Readonly<{
  allowed: (clerkId: string) => Promise<boolean>;
  record: (event: FunnelEvent) => Promise<unknown>;
  capture: (event: FunnelEvent) => void;
  logError: (message: string, errorName: string) => void;
}>;

/** One event's way out: the person's switch, then the ledger row, then the send. */
export const sendFunnelEvent = async (
  event: FunnelEvent,
  { allowed, record, capture, logError }: FunnelPorts,
): Promise<void> => {
  if (!(await allowed(event.distinctId))) return;
  try {
    await record(event);
  } catch (error) {
    logError(
      "[analytics] event dropped: the disclosure ledger could not be written",
      error instanceof Error ? error.name : "unknown",
    );
    return;
  }
  capture(event);
};

const liveSink = (): FunnelSink | null => {
  const client = posthogServer();
  if (client === null) return null;
  const ports: FunnelPorts = {
    allowed: usageStatisticsAllowed,
    record: ({ distinctId, event }) =>
      recordDisclosure(
        telemetryDisclosure({ distinctId, event, synthetic: dataMode() === "synthetic" }),
      ),
    capture: ({ distinctId, event, properties }) =>
      client.capture({ distinctId, event, properties: { ...properties } }),
    logError: (message, errorName) => console.error(message, errorName),
  };
  return (event) => void sendFunnelEvent(event, ports);
};

const emit = (event: FunnelEvent, sink: FunnelSink | null): void => {
  sink?.(event);
};

export const trackPromptSent = (
  sent: Readonly<{
    clerkId: string;
    threadId: string;
    turnId: string;
    modelIds: readonly string[];
  }>,
  sink: FunnelSink | null = liveSink(),
): void =>
  emit(
    {
      distinctId: sent.clerkId,
      event: "prompt_sent",
      properties: {
        threadId: sent.threadId,
        turnId: sent.turnId,
        modelIds: sent.modelIds,
        modelCount: sent.modelIds.length,
      },
    },
    sink,
  );

export const trackModelAnswered = (
  answered: Readonly<{
    clerkId: string;
    turnId: string;
    modelId: string;
    status: "COMPLETE" | "FAILED";
  }>,
  sink: FunnelSink | null = liveSink(),
): void =>
  emit(
    {
      distinctId: answered.clerkId,
      event: "model_answered",
      properties: {
        turnId: answered.turnId,
        modelId: answered.modelId,
        status: answered.status,
      },
    },
    sink,
  );
