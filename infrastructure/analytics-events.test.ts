import { describe, expect, test } from "bun:test";

import {
  type FunnelEvent,
  type FunnelPorts,
  sendFunnelEvent,
  trackModelAnswered,
  trackPromptSent,
} from "./analytics-events";

const collect = () => {
  const events: FunnelEvent[] = [];
  return { events, sink: (event: FunnelEvent) => events.push(event) };
};

describe("funnel events", () => {
  test("prompt_sent carries ids and counts only", () => {
    const { events, sink } = collect();
    trackPromptSent(
      { clerkId: "u1", threadId: "th1", turnId: "t1", modelIds: ["a", "b"] },
      sink,
    );
    expect(events).toEqual([
      {
        distinctId: "u1",
        event: "prompt_sent",
        properties: {
          threadId: "th1",
          turnId: "t1",
          modelIds: ["a", "b"],
          modelCount: 2,
        },
      },
    ]);
  });

  test("model_answered", () => {
    const { events, sink } = collect();
    trackModelAnswered(
      { clerkId: "u1", turnId: "t1", modelId: "a", status: "FAILED" },
      sink,
    );
    expect(events.map((event) => event.event)).toEqual(["model_answered"]);
    expect(events[0]?.properties).toEqual({
      turnId: "t1",
      modelId: "a",
      status: "FAILED",
    });
  });

  test("no sink means nothing is sent and nothing throws", () => {
    expect(() =>
      trackModelAnswered(
        { clerkId: "u1", turnId: "t1", modelId: "a", status: "COMPLETE" },
        null,
      ),
    ).not.toThrow();
  });
});

describe("sendFunnelEvent", () => {
  const EVENT: FunnelEvent = {
    distinctId: "u1",
    event: "model_answered",
    properties: { turnId: "t1", modelId: "a", status: "COMPLETE" },
  };

  const steps = (overrides: Partial<FunnelPorts> = {}) => {
    const log: string[] = [];
    const ports: FunnelPorts = {
      allowed: async (clerkId) => {
        log.push(`asked ${clerkId}`);
        return true;
      },
      record: async () => log.push("recorded"),
      capture: () => log.push("sent"),
      logError: (message, name) => log.push(`${message} ${name}`),
      ...overrides,
    };
    return { log, ports };
  };

  test("asks the person's switch, then writes the ledger row, then sends", async () => {
    const { log, ports } = steps();
    await sendFunnelEvent(EVENT, ports);
    expect(log).toEqual(["asked u1", "recorded", "sent"]);
  });

  test("switched off: no ledger row and nothing sent", async () => {
    const { log, ports } = steps({ allowed: async () => false });
    await sendFunnelEvent(EVENT, ports);
    expect(log).toEqual([]);
  });

  test("a ledger row that cannot be written drops the event", async () => {
    const { log, ports } = steps({
      record: async () => {
        throw new TypeError("connection to 10.0.0.7 refused");
      },
    });
    await sendFunnelEvent(EVENT, ports);
    expect(log).toEqual([
      "asked u1",
      "[analytics] event dropped: the disclosure ledger could not be written TypeError",
    ]);
  });
});
