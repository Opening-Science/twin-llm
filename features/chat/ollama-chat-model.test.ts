import { describe, expect, test } from "bun:test";

import { generateText, streamText } from "ai";

import { asFetch } from "@/infrastructure/as-fetch";
import {
  FIRST_BYTE_TIMEOUT_MESSAGE,
  IDLE_TIMEOUT_MESSAGE,
  isTimeoutError,
  withFirstByteTimeout,
} from "@/infrastructure/first-byte-timeout-fetch";

import { ollamaChatModel } from "./ollama-chat-model";

const REPLY = JSON.stringify({
  model: "qwen3:4b",
  created_at: "2026-10-27T00:00:00Z",
  message: { role: "assistant", content: "Short." },
  done: true,
  done_reason: "stop",
  prompt_eval_count: 12,
  eval_count: 2,
});

const recordingFetch = () => {
  const calls: { url: string; body: unknown }[] = [];
  const fetchFn: typeof fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        body: JSON.parse(typeof init?.body === "string" ? init.body : "null"),
      });
      return new Response(REPLY, { headers: { "content-type": "application/json" } });
    },
    { preconnect: fetch.preconnect },
  );
  return { calls, fetchFn };
};

describe("ollamaChatModel", () => {
  test("posts to the native /api/chat with num_ctx and thinking off", async () => {
    const { calls, fetchFn } = recordingFetch();
    const result = await generateText({
      model: ollamaChatModel("qwen3:4b", {
        baseUrl: "http://127.0.0.1:11434/v1",
        numCtx: 16_384,
        fetch: fetchFn,
      }),
      prompt: "Hi",
    });
    expect(result.text).toBe("Short.");
    expect(calls.map((call) => call.url)).toEqual(["http://127.0.0.1:11434/api/chat"]);
    expect(calls[0]?.body).toMatchObject({
      model: "qwen3:4b",
      think: false,
      options: { num_ctx: 16_384 },
      stream: false,
    });
  });

  test("a base URL without /v1 or with a trailing slash reaches the same root", async () => {
    const { calls, fetchFn } = recordingFetch();
    await generateText({
      model: ollamaChatModel("qwen3:4b", {
        baseUrl: "http://localhost:11434/",
        numCtx: 32_768,
        fetch: fetchFn,
      }),
      prompt: "Hi",
    });
    expect(calls.map((call) => call.url)).toEqual(["http://localhost:11434/api/chat"]);
    expect(calls[0]?.body).toMatchObject({ options: { num_ctx: 32_768 } });
  });
});

/** Ollama's stream: headers at once, then `lines` as NDJSON, then nothing more. */
const stallingFetch = (lines: readonly object[]) => {
  let calls = 0;
  const call = async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        for (const line of lines) {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        }
        init?.signal?.addEventListener("abort", () =>
          controller.error(init.signal?.reason),
        );
      },
    });
    return new Response(body, { headers: { "content-type": "application/x-ndjson" } });
  };
  return { fetch: asFetch(call, fetch), calls: () => calls };
};

const timedOutRun = async (lines: readonly object[]) => {
  const stalling = stallingFetch(lines);
  const errors: unknown[] = [];
  const finished: string[] = [];
  const result = streamText({
    model: ollamaChatModel("qwen3:4b", {
      baseUrl: "http://127.0.0.1:11434/v1",
      numCtx: 16_384,
      fetch: asFetch(
        withFirstByteTimeout({ fetch: stalling.fetch, timeoutMs: 20, idleTimeoutMs: 20 }),
        fetch,
      ),
    }),
    prompt: "Synthetic question",
    onError: ({ error }) => {
      errors.push(error);
    },
    onFinish: ({ finishReason }) => {
      finished.push(finishReason);
    },
  });
  await result.consumeStream();
  return { errors, finished, calls: stalling.calls() };
};

describe("ollamaChatModel past its time limits", () => {
  test("a model that never sends fails once, as a TimeoutError, not retried", async () => {
    const { errors, finished, calls } = await timedOutRun([]);
    // The SDK still finishes the step, as "error"; `runTwinTurn` stores nothing from it.
    expect(finished).toEqual(["error"]);
    expect(calls).toBe(1);
    expect(errors).toHaveLength(1);
    expect(isTimeoutError(errors[0])).toBe(true);
    expect((errors[0] as Error).message).toContain(FIRST_BYTE_TIMEOUT_MESSAGE);
  });

  test("no headers at all fails once too, through the SDK's own error path", async () => {
    let calls = 0;
    const silent = asFetch(
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          calls += 1;
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
      fetch,
    );
    const errors: unknown[] = [];
    const result = streamText({
      model: ollamaChatModel("qwen3:4b", {
        baseUrl: "http://127.0.0.1:11434/v1",
        numCtx: 16_384,
        fetch: asFetch(
          withFirstByteTimeout({ fetch: silent, timeoutMs: 20, idleTimeoutMs: 20 }),
          fetch,
        ),
      }),
      prompt: "Synthetic question",
      onError: ({ error }) => {
        errors.push(error);
      },
    });
    await result.consumeStream();
    expect(calls).toBe(1);
    expect(errors.map(isTimeoutError)).toEqual([true]);
  });

  test("a model that starts and then hangs fails the same way", async () => {
    const { errors, calls } = await timedOutRun([
      {
        model: "qwen3:4b",
        created_at: "2026-12-20T00:00:00Z",
        message: { role: "assistant", content: "Partly" },
        done: false,
      },
    ]);
    expect(calls).toBe(1);
    expect(errors).toHaveLength(1);
    expect(isTimeoutError(errors[0])).toBe(true);
    expect((errors[0] as Error).message).toContain(IDLE_TIMEOUT_MESSAGE);
  });
});
