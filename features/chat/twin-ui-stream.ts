import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  type InferUIMessageChunk,
} from "ai";

import {
  DATA_VIEW_PART,
  toChatViews,
  VIEW_OUTPUT_TOOLS,
} from "@/infrastructure/chat-view";
import type {
  ChatUIMessage,
  ModelResponseMetrics,
} from "@/infrastructure/model-response-metrics";
import { NUMBER_REVIEW_PART } from "@/infrastructure/number-review";

/**
 * A slow local model can think for minutes before its first text token, and
 * the provider does not pass that thinking on, so the connection would carry
 * nothing at all. A proxy or browser may close a connection that quiet. The
 * AI SDK has no ping part, so a transient data part goes out instead: the
 * browser's `readUIMessageStream` skips it without touching the message.
 */
export const HEARTBEAT_INTERVAL_MS = 15_000;

type Chunk = InferUIMessageChunk<ChatUIMessage>;

/**
 * Passes every chunk on and, after a `show_view` or `open_view` call's output,
 * adds a `data-view` part with the view it returned (one per view for
 * `gbd_profile`, #403). The view is built on the
 * server from audited rows (`show-view-tool.ts`) or read back from the thread
 * (`view-tools.ts`); this only forwards it. A refusal is not a view, so it adds
 * nothing.
 */
export const withViewParts = (): TransformStream<Chunk, Chunk> => {
  const viewCalls = new Set<string>();
  return new TransformStream<Chunk, Chunk>({
    transform: (chunk, controller) => {
      controller.enqueue(chunk);
      if (
        (chunk.type === "tool-input-start" || chunk.type === "tool-input-available") &&
        VIEW_OUTPUT_TOOLS.has(chunk.toolName)
      ) {
        viewCalls.add(chunk.toolCallId);
        return;
      }
      if (chunk.type !== "tool-output-available") return;
      if (!viewCalls.has(chunk.toolCallId)) return;
      for (const view of toChatViews(chunk.output)) {
        controller.enqueue({ type: DATA_VIEW_PART, id: view.id, data: view });
      }
    },
  });
};

/** Reads `stream` to its end, handing each chunk to `write` in order. */
const drain = async (
  stream: ReadableStream<Chunk>,
  write: (chunk: Chunk) => void,
): Promise<void> => {
  const reader = stream.getReader();
  const next = async (): Promise<void> => {
    const { done, value } = await reader.read();
    if (done) return;
    write(value);
    return next();
  };
  return next();
};

/**
 * The browser's half of one turn. The model's own parts stream through as they
 * come, each view after the tool call that drew it, without their `finish`
 * chunk; that waits for the model stream to drain and for `finished`, so the
 * order is always all text, then metadata (metrics and the response document),
 * then `finish`.
 * `finished` resolving to null still ends the stream, just without metadata.
 *
 * `reviewing` resolves true when an Ultra answer's number check starts (#366);
 * a `data-number-review` part then tells the browser, before the
 * metadata that carries the check's result.
 */
export const twinUIMessageResponse = ({
  modelStream,
  finished,
  reviewing,
  onError,
  heartbeatMs = HEARTBEAT_INTERVAL_MS,
}: Readonly<{
  modelStream: ReadableStream<Chunk>;
  finished: Promise<ModelResponseMetrics | null>;
  reviewing?: Promise<boolean>;
  onError: (error: unknown) => string;
  heartbeatMs?: number;
}>): Response =>
  createUIMessageStreamResponse({
    stream: createUIMessageStream<ChatUIMessage>({
      execute: async ({ writer }) => {
        void reviewing?.then((started) => {
          if (started) {
            // Not transient: the browser reads it from the message's parts.
            writer.write({ type: NUMBER_REVIEW_PART, data: { state: "running" } });
          }
        });
        const heartbeat = setInterval(() => {
          writer.write({ type: "data-heartbeat", data: null, transient: true });
        }, heartbeatMs);
        try {
          // Drained here, not merged: `merge` returns at once, so `finish`
          // could overtake text still in flight (#1012).
          await drain(modelStream.pipeThrough(withViewParts()), (chunk) =>
            writer.write(chunk),
          ).catch((error: unknown) => {
            writer.write({ type: "error", errorText: onError(error) });
          });
          const metadata = await finished;
          if (metadata)
            writer.write({ type: "message-metadata", messageMetadata: metadata });
          writer.write({ type: "finish" });
        } finally {
          clearInterval(heartbeat);
        }
      },
      onError,
    }),
  });
