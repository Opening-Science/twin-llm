import { describe, expect, test } from "bun:test";

import { MockLanguageModelV4 } from "ai/test";

import {
  IDLE_TIMEOUT_MESSAGE,
  MODEL_TIMED_OUT_SENTENCE,
} from "@/infrastructure/first-byte-timeout-fetch";

import {
  createStreamModelResponse,
  type StreamContext,
} from "./create-stream-model-response";

/**
 * A model out of time on the server: the answer row ends FAILED, never
 * COMPLETE, and the browser gets the plain sentence. Fake model and ports;
 * synthetic ids.
 */

const CONTEXT: StreamContext = {
  clerkId: "user_synthetic_1",
  genomeThread: false,
  ouraSummary: null,
  whoopSummary: null,
  googleHealthSummary: null,
  vitronicSummary: null,
};

const outOfTime = () =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: new ReadableStream<never>({
        start: (controller) => {
          const enqueue = (part: unknown) => controller.enqueue(part as never);
          enqueue({ type: "text-start", id: "t" });
          enqueue({ type: "text-delta", id: "t", delta: "Partly" });
          enqueue({
            type: "error",
            error: new DOMException(IDLE_TIMEOUT_MESSAGE, "TimeoutError"),
          });
          controller.close();
        },
      }),
    }),
  });

const respondWith = (model: MockLanguageModelV4) => {
  const log: string[] = [];
  const respond = createStreamModelResponse({
    settings: () => ({ dataMode: "synthetic", provider: "ollama" }),
    chatIsLocal: () => true,
    resolveModel: () => model,
    genomeTools: () => undefined,
    variantTools: async () => undefined,
    importedTools: () => undefined,
    loadAudit: async () => [],
    store: {
      writeComplete: async () => {
        log.push("complete");
      },
      writeStopped: async () => {
        log.push("stopped");
      },
      writeFailed: async () => {
        log.push("failed");
      },
      markRefused: async () => {
        log.push("refused");
      },
      loadViews: async () => [],
    },
    analytics: { answered: () => undefined, generation: async () => undefined },
  });
  return { respond, log };
};

describe("a model out of time", () => {
  test("ends the answer failed, once, and tells the browser in a plain sentence", async () => {
    const { respond, log } = respondWith(outOfTime());
    const response = await respond(
      {
        turnId: "turn-synthetic-1",
        modelId: "synthetic/model",
        messages: [
          { role: "user", content: "How did synthetic subject 29bbf012 sleep?" },
        ],
      },
      CONTEXT,
    );
    const body = await response.text();
    await Bun.sleep(20);
    expect(log).toEqual(["failed"]);
    expect(body).toContain(JSON.stringify(MODEL_TIMED_OUT_SENTENCE));
    expect(body).not.toContain(IDLE_TIMEOUT_MESSAGE);
  });
});
