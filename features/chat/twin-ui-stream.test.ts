import { describe, expect, test } from "bun:test";

import type { InferUIMessageChunk } from "ai";

import { timeseriesView } from "@/infrastructure/chat-view";
import type {
  ChatUIMessage,
  ModelResponseMetrics,
} from "@/infrastructure/model-response-metrics";

import { twinUIMessageResponse, withViewParts } from "./twin-ui-stream";

type Chunk = InferUIMessageChunk<ChatUIMessage>;

const view = timeseriesView({
  spec: {
    measure: "sleep.score",
    label: "Sleep score",
    unit: null,
    window: { start: "2026-10-01", end: "2026-10-31" },
    subject: null,
    points: [{ at: "2026-10-01T00:00:00.000Z", value: 77 }],
  },
  sourceAuditIds: ["7"],
});

const run = async (chunks: readonly Chunk[]): Promise<Chunk[]> => {
  const stream = new ReadableStream<Chunk>({
    start: (controller) => {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  }).pipeThrough(withViewParts());
  const reader = stream.getReader();
  const read = async (done: readonly Chunk[]): Promise<Chunk[]> => {
    const next = await reader.read();
    return next.done ? [...done] : read([...done, next.value]);
  };
  return read([]);
};

describe("withViewParts", () => {
  test("a show_view output is followed by a data-view part carrying the view", async () => {
    const chunks: Chunk[] = [
      {
        type: "tool-input-available",
        toolCallId: "c1",
        toolName: "show_view",
        input: {},
      },
      { type: "tool-output-available", toolCallId: "c1", output: view },
    ];
    expect(await run(chunks)).toEqual([
      ...chunks,
      { type: "data-view", id: "view-7", data: view },
    ]);
  });

  test("a reopened view streams as a data-view part the same way", async () => {
    const chunks: Chunk[] = [
      { type: "tool-input-start", toolCallId: "c3", toolName: "open_view" },
      { type: "tool-output-available", toolCallId: "c3", output: view },
    ];
    expect(await run(chunks)).toEqual([
      ...chunks,
      { type: "data-view", id: "view-7", data: view },
    ]);
  });

  test("a gbd_profile output adds one data-view part per view (#403)", async () => {
    const other = { ...view, id: "view-8", sourceAuditIds: ["8"] };
    const chunks: Chunk[] = [
      {
        type: "tool-input-available",
        toolCallId: "c4",
        toolName: "gbd_profile",
        input: {},
      },
      {
        type: "tool-output-available",
        toolCallId: "c4",
        output: { views: [view, other] },
      },
    ];
    expect(await run(chunks)).toEqual([
      ...chunks,
      { type: "data-view", id: "view-7", data: view },
      { type: "data-view", id: "view-8", data: other },
    ]);
  });

  test("other tools and show_view refusals add nothing", async () => {
    const chunks: Chunk[] = [
      { type: "tool-input-available", toolCallId: "c1", toolName: "trend", input: {} },
      { type: "tool-output-available", toolCallId: "c1", output: view },
      { type: "tool-input-start", toolCallId: "c2", toolName: "show_view" },
      {
        type: "tool-output-available",
        toolCallId: "c2",
        output: { code: "SUBJECT_REQUIRED", error: "x" },
      },
    ];
    expect(await run(chunks)).toEqual(chunks);
  });
});

describe("twinUIMessageResponse and the number check (#366)", () => {
  const empty = () =>
    new ReadableStream<Chunk>({
      start: (controller) => controller.close(),
    });

  const partsOf = async (reviewing?: Promise<boolean>): Promise<string> =>
    twinUIMessageResponse({
      modelStream: empty(),
      finished: Promise.resolve(null),
      ...(reviewing === undefined ? {} : { reviewing }),
      onError: () => "failed",
    }).text();

  test("a started check is announced before the stream ends", async () => {
    const body = await partsOf(Promise.resolve(true));
    expect(body).toContain('{"type":"data-number-review","data":{"state":"running"}}');
    expect(body.indexOf("data-number-review")).toBeLessThan(body.indexOf('"finish"'));
  });

  test("no check, no part", async () => {
    expect(await partsOf(Promise.resolve(false))).not.toContain("data-number-review");
    expect(await partsOf()).not.toContain("data-number-review");
  });
});

describe("twinUIMessageResponse order: all text, then metadata, then finish", () => {
  const METRICS: ModelResponseMetrics = {
    modelId: "qwen3:4b",
    timeToFirstTokenMs: 200,
    tokensPerSecond: 12,
    inputTokens: 900,
    outputTokens: 40,
    totalTokens: 940,
    costUsd: 0,
  };

  const FINISH = '"type":"finish"';

  const pause = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  /**
   * Synthetic text in two halves. `finished` settles where `settleAt` says:
   * between the halves (the store write wins the race) or as the stream closes.
   */
  const twoHalves = (settleAt: "between" | "close") => {
    let settle: (metadata: ModelResponseMetrics | null) => void = () => undefined;
    const finished = new Promise<ModelResponseMetrics | null>((resolve) => {
      settle = resolve;
    });
    const modelStream = new ReadableStream<Chunk>({
      start: async (controller) => {
        controller.enqueue({ type: "start" });
        controller.enqueue({ type: "text-start", id: "t1" });
        controller.enqueue({ type: "text-delta", id: "t1", delta: "first half " });
        if (settleAt === "between") settle(METRICS);
        await pause(20);
        controller.enqueue({ type: "text-delta", id: "t1", delta: "second half" });
        controller.enqueue({ type: "text-end", id: "t1" });
        controller.close();
        if (settleAt === "close") settle(METRICS);
      },
    });
    return { modelStream, finished };
  };

  const NEEDLES = [
    '"first half "',
    '"second half"',
    '"text-end"',
    '"message-metadata"',
    FINISH,
  ] as const;

  const inOrder = (body: string): boolean => {
    const positions = NEEDLES.map((needle) => body.indexOf(needle));
    return positions.every(
      (at, i) => at !== -1 && (i === 0 || at > (positions[i - 1] ?? -1)),
    );
  };

  test.each(["between", "close"] as const)(
    "finished settling %s the text still ends the stream after every text part",
    async (settleAt) => {
      const body = await twinUIMessageResponse({
        ...twoHalves(settleAt),
        onError: () => "failed",
        heartbeatMs: 5,
      }).text();
      expect(inOrder(body)).toBe(true);
    },
  );

  test("keep-alives go out while the model is quiet and stop after finish", async () => {
    const body = await twinUIMessageResponse({
      ...twoHalves("close"),
      onError: () => "failed",
      heartbeatMs: 5,
    }).text();
    expect(body).toContain('"data-heartbeat"');
    expect(body.slice(body.indexOf(FINISH))).not.toContain("data-heartbeat");
  });

  test("a model stream that fails shows the safe message, never the provider's", async () => {
    const modelStream = new ReadableStream<Chunk>({
      start: (controller) => {
        controller.enqueue({ type: "start" });
        controller.error(new Error("provider secret: upstream 502 at 10.0.0.7"));
      },
    });
    const body = await twinUIMessageResponse({
      modelStream,
      finished: Promise.resolve(null),
      onError: () => "The model could not answer.",
      heartbeatMs: 5,
    }).text();
    expect(body).toContain("The model could not answer.");
    expect(body).not.toContain("provider secret");
  });
});
