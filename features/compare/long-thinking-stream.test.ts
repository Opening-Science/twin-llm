import { describe, expect, test } from "bun:test";

import type { InferUIMessageChunk } from "ai";

import { chatResponseMetadata } from "@/features/chat/response-document";
import { twinUIMessageResponse } from "@/features/chat/twin-ui-stream";
import type {
  ChatUIMessage,
  ModelResponseMetrics,
} from "@/infrastructure/model-response-metrics";

import { type AnswerRequest, type StreamProgress, streamAnswer } from "./answer-stream";
import {
  finishedAnswer as columnText,
  stoppedAnswerText,
  streamingView,
} from "./answer-text";
import type { AnswerState } from "./conversation";
import { finishedAnswer } from "./turn-updates";

/**
 * #1012: a local model thought for minutes before its first token; the saved
 * answer was whole, but the live column showed no text until a reload. Each
 * case runs the server's real stream (`twinUIMessageResponse`) into the
 * browser's real reader (`streamAnswer`), then into the column's state.
 * Synthetic replies only; no person's data.
 */

type Chunk = InferUIMessageChunk<ChatUIMessage>;
type Metadata = ReturnType<typeof chatResponseMetadata>;

const REQUEST: AnswerRequest = {
  modelId: "qwen3:4b",
  turnId: "turn-synthetic-1012",
  messages: [{ role: "user", content: "How did synthetic subject 29bbf012 sleep?" }],
};

const METRICS: ModelResponseMetrics = {
  modelId: "qwen3:4b",
  timeToFirstTokenMs: 180_000,
  tokensPerSecond: 12,
  inputTokens: 900,
  outputTokens: 40,
  totalTokens: 940,
  costUsd: 0,
};

const DOCUMENT = {
  schema_version: "twin-llm.response.v1.1",
  intended_use: "research_hypothesis_generation_n_of_1",
  not_for_diagnostic_use: true,
  sufficient_data: true,
  abstained: false,
  answer_class: "analytics",
  data_basis: {
    evidence_keys: [],
    hallucinated_keys: [],
    tool_calls: [],
    sources: { gbd: [], guidelines: [], knowledge: [], literature: [] },
    gbd_rows: [],
  },
  uncertainty: { model_statement: null, level: "low", reasons: [] },
  next_step: "none",
  interpretation: { kind: "none" },
};

const STREAMING: AnswerState = {
  id: "answer-1012",
  modelId: "qwen3:4b",
  modelName: "Qwen3 4B",
  status: "STREAMING",
  text: "",
  metrics: null,
};

/** Stand-ins for 15 s and 3 min: twelve keep-alives' worth of silence. */
const HEARTBEAT_MS = 5;
const SILENCE_MS = 60;
/** The store write `onFinish` waits for before the stream may end. */
const STORE_MS = 5;

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * A model silent for `SILENCE_MS` before its first text, as the route builds
 * it: `start` at once, the text later, no `finish` of its own. `finished`
 * settles once the answer is stored, as `onFinish` settles it.
 */
const slowModel = (text: string) => {
  let settle: (metadata: Metadata | null) => void = () => undefined;
  const finished = new Promise<Metadata | null>((resolve) => {
    settle = resolve;
  });
  const modelStream = new ReadableStream<Chunk>({
    start: async (controller) => {
      controller.enqueue({ type: "start" });
      await pause(SILENCE_MS);
      controller.enqueue({ type: "text-start", id: "t1" });
      controller.enqueue({ type: "text-delta", id: "t1", delta: text });
      controller.enqueue({ type: "text-end", id: "t1" });
      controller.close();
      await pause(STORE_MS);
      settle(chatResponseMetadata(METRICS, DOCUMENT));
    },
  });
  return { modelStream, finished };
};

const FINISH_EVENT = 'data: {"type":"finish"}';

/** The bytes as sent, kept for checks; `cutBeforeFinish` drops the connection there. */
const wire = (response: Response, cutBeforeFinish: boolean) => {
  const sent: string[] = [];
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const source = response.body ?? new ReadableStream<Uint8Array>();
  const body = source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (bytes, controller) => {
        const piece = decoder.decode(bytes, { stream: true });
        const at = piece.indexOf(FINISH_EVENT);
        if (cutBeforeFinish && at !== -1) {
          const before = piece.slice(0, at);
          sent.push(before);
          if (before !== "") controller.enqueue(encoder.encode(before));
          controller.terminate();
          return;
        }
        sent.push(piece);
        controller.enqueue(bytes);
      },
    }),
  );
  return { body, sent: () => sent.join("") };
};

const run = async (text: string, cutBeforeFinish = false) => {
  const { modelStream, finished } = slowModel(text);
  const response = twinUIMessageResponse({
    modelStream,
    finished,
    onError: () => "failed",
    heartbeatMs: HEARTBEAT_MS,
  });
  const connection = wire(response, cutBeforeFinish);
  const updates: StreamProgress[] = [];
  const result = await streamAnswer(
    REQUEST,
    (progress) => updates.push(progress),
    async () =>
      new Response(connection.body, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
  );
  const column = finishedAnswer(
    STREAMING,
    result,
    null,
    new Date("2026-12-13T10:00:00Z"),
  );
  return { result, updates, column, sent: connection.sent() };
};

const ANSWER = "Synthetic subject slept 7.2 h on average.";
const STRUCTURED = `## Reasoning\nSleep was steady.\n\n## Answer\n${ANSWER}`;

const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

describe("a long thinking phase before the first token (#1012)", () => {
  test("keep-alives only, then text, then finish: the column completes with its text", async () => {
    const { result, updates, column, sent } = await run(STRUCTURED);
    const beforeText = sent.slice(0, sent.indexOf('"text-start"'));
    expect(count(beforeText, '"data-heartbeat"')).toBeGreaterThan(2);
    // The keep-alives stop with the answer and never reach the column.
    expect(count(sent.slice(sent.indexOf(FINISH_EVENT)), '"data-heartbeat"')).toBe(0);
    expect(updates.every((each) => each.text === "" || each.text === STRUCTURED)).toBe(
      true,
    );
    expect(result.ending).toBe("COMPLETE");
    expect(result.metrics).toEqual(METRICS);
    expect(column.status).toBe("COMPLETE");
    expect(column.lost).toBeUndefined();
    expect(columnText(column.text).answer).toBe(ANSWER);
  });

  test("text that never gets an Answer heading says preparing live, then shows whole once finished", async () => {
    const { result, column } = await run(ANSWER);
    expect(streamingView(ANSWER)).toEqual({ kind: "preparing" });
    expect(result.ending).toBe("COMPLETE");
    expect(column.status).toBe("COMPLETE");
    expect(columnText(column.text).answer).toBe(ANSWER);
  });

  test("a stream cut before finish, while the answer was saved, is LOST: no text on screen until a reload", async () => {
    const { result, column } = await run(STRUCTURED, true);
    // The server got as far as its metadata: it had stored the whole answer.
    expect(result.metrics).toEqual(METRICS);
    expect(result.text).toBe(STRUCTURED);
    expect(stoppedAnswerText(result.text)).toBe(ANSWER);
    // Today the column keeps the text in state but shows only the lost notice
    // (`answer-column.tsx`), whose line asks for a reload: the #1012 symptom.
    expect(result.ending).toBe("LOST");
    expect(column.status).toBe("FAILED");
    expect(column.lost).toBe(true);
    expect(column.text).toBe(STRUCTURED);
  });
});
