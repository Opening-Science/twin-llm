import { describe, expect, test } from "bun:test";

import { tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";

import {
  drainKnowledgeTurn,
  type KnowledgeCitation,
  recordKnowledgeTurn,
} from "@/packages/knowledge/collector";
import type { QueryToolPorts } from "@/packages/query-tools/ports";
import { type AuditTransaction, appendInTransaction } from "@/packages/audit/append";

import { type AppliedEffort, applyEffort } from "@/infrastructure/chat-effort";
import type { ChatImage } from "@/infrastructure/chat-images";

import { createChatTools } from "./chat-tools";
import type { ResponseToolCall } from "./response/document-v1";
import {
  lastStepWithoutTools,
  runTwinTurn,
  type TwinTurnFinish,
  type TwinTurnStopped,
} from "./run-twin-turn";
import { buildTwinSystemPrompt } from "./twin-system-prompt";

/**
 * The turn the chat route and the eval harness share: what the model
 * is sent, the step limit, first-token timing and the document's audit read.
 * Fake model and fake query ports only; synthetic refs.
 */

const SUBJECT = "synthetic-subject-a";
const NO_WEARABLES = { oura: null, whoop: null, googleHealth: null, vitronic: null };

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

const streamOf = (parts: readonly Record<string, unknown>[]) => ({
  stream: new ReadableStream({
    start: (controller) => {
      parts.forEach((part) => controller.enqueue(part as never));
      controller.close();
    },
  }),
});

const toolCall = (id: string) => [
  {
    type: "tool-call",
    toolCallId: id,
    toolName: "trend",
    input: JSON.stringify({
      subject_ref: SUBJECT,
      loinc: "4548-4",
      start: "2024-01-01T00:00:00Z",
      end: "2026-01-01T00:00:00Z",
    }),
  },
  { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_calls" }, usage },
];

const text = (delta: string) => [
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta },
  { type: "text-delta", id: "t", delta: " more" },
  { type: "text-end", id: "t" },
  { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
];

const ports: QueryToolPorts = {
  findSubject: async () => ({ isSynthetic: true, cohortId: "synthea-v4-seed42" }),
  findCohortObservations: async () => [],
  findObservations: async () => [],
  appendAudit: async () => undefined,
};

const run = (
  model: MockLanguageModelV4,
  effort: AppliedEffort | null = null,
  auditRows: readonly ResponseToolCall[] = [],
  images: readonly ChatImage[] | undefined = undefined,
) =>
  new Promise<{ finish: TwinTurnFinish; firstTokens: number; audited: string[] }>(
    (resolve, reject) => {
      let firstTokens = 0;
      const audited: string[] = [];
      const result = runTwinTurn(
        {
          model,
          tools: createChatTools(
            { actor: "test", sessionId: "turn-1", mode: "synthetic" },
            { query: ports },
          ),
          mode: "synthetic",
          effort,
          loadAudit: async (turnId): Promise<readonly ResponseToolCall[]> => {
            audited.push(turnId);
            return auditRows;
          },
        },
        {
          turnId: "turn-1",
          messages: [
            { role: "user", content: "First question" },
            { role: "assistant", content: "First answer" },
            { role: "user", content: "Second question" },
          ],
          ...(images === undefined ? {} : { images }),
          wearables: NO_WEARABLES,
        },
        {
          onFirstToken: () => {
            firstTokens += 1;
          },
          onFinish: async (finish) => {
            resolve({ finish, firstTokens, audited });
          },
          onError: async (error) => reject(error),
          onAbort: () => reject(new Error("aborted")),
        },
      );
      void result.consumeStream();
    },
  );

type HookEvent = "first-token" | "finish" | "error" | "abort";

/** Settles on whichever end hook fires first and reports every hook call in order. */
const hookEvents = (model: MockLanguageModelV4, abortSignal?: AbortSignal) =>
  new Promise<{ events: HookEvent[]; error: unknown }>((resolve) => {
    const events: HookEvent[] = [];
    const result = runTwinTurn(
      {
        model,
        tools: createChatTools(
          { actor: "test", sessionId: "turn-2", mode: "synthetic" },
          { query: ports },
        ),
        mode: "synthetic",
        loadAudit: async () => [],
      },
      {
        turnId: "turn-2",
        messages: [{ role: "user", content: "Question" }],
        wearables: NO_WEARABLES,
        abortSignal,
      },
      {
        onFirstToken: () => void events.push("first-token"),
        onFinish: async () => {
          events.push("finish");
          resolve({ events, error: null });
        },
        onError: async (error) => {
          events.push("error");
          resolve({ events, error });
        },
        onAbort: () => {
          events.push("abort");
          resolve({ events, error: null });
        },
      },
    );
    void Promise.resolve(result.consumeStream({ onError: () => undefined }));
  });

/** Writes `written`, then says nothing until its signal fires, as a real fetch does. */
const writesThenWaits = (written: string, signal: AbortSignal | undefined) =>
  new ReadableStream<never>({
    start: (controller) => {
      const enqueue = (part: unknown) => controller.enqueue(part as never);
      enqueue({ type: "text-start", id: "t" });
      enqueue({ type: "text-delta", id: "t", delta: written });
      signal?.addEventListener("abort", () => controller.error(signal.reason));
    },
  });

const CITATION: KnowledgeCitation = {
  tool: "knowledge.knowledge_search",
  id: "opentwin-metric-glossary",
  title: "Metric glossary",
  file: "knowledge/opentwin/metric-glossary.md",
  sectionHeading: "HRV",
  licence: "CC-BY-4.0",
};

/** A model that never answers, but stops when its signal fires, as a real fetch does. */
const abortableSilence = (signal: AbortSignal | undefined) =>
  new ReadableStream<never>({
    start: (controller) => {
      if (signal?.aborted) controller.error(signal.reason);
      signal?.addEventListener("abort", () => controller.error(signal.reason));
    },
  });

describe("runTwinTurn", () => {
  test("sends the synthetic-mode prompt, the messages and every chat tool", async () => {
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const { finish, firstTokens } = await run(model);

    const call = model.doStreamCalls[0];
    expect(call?.prompt[0]).toEqual({
      role: "system",
      content: buildTwinSystemPrompt({ mode: "synthetic", ...NO_WEARABLES }),
    });
    expect(
      call?.prompt
        .slice(1)
        .map((message) => [
          message.role,
          Array.isArray(message.content)
            ? message.content
                .map((part) => ("text" in part ? part.text : part.type))
                .join("")
            : message.content,
        ]),
    ).toEqual([
      ["user", "First question"],
      ["assistant", "First answer"],
      ["user", "Second question"],
    ]);
    expect((call?.tools ?? []).map((tool) => tool.name).sort()).toEqual(
      Object.keys(
        createChatTools({ actor: "test", sessionId: "turn-1", mode: "synthetic" }),
      ).sort(),
    );
    // Sampling is left to the provider, as the route always did.
    expect([call?.temperature, call?.topP, call?.maxOutputTokens, call?.seed]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(firstTokens).toBe(2);
    expect(finish.text).toBe("Hi more");
    expect(finish.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  });

  test("stops after eight steps, the last without tools, and builds the document from this turn's audit", async () => {
    // A model that calls a tool whenever it is offered one.
    const model = new MockLanguageModelV4({
      doStream: async ({ tools }) =>
        streamOf(
          (tools ?? []).length === 0 ? text("Answer") : toolCall(`call-${Math.random()}`),
        ),
    });
    const { finish, audited } = await run(model);

    expect(model.doStreamCalls.length).toBe(8);
    expect(model.doStreamCalls.map((call) => (call.tools ?? []).length > 0)).toEqual([
      ...Array.from({ length: 7 }, () => true),
      false,
    ]);
    expect(finish.text).toBe("Answer more");
    expect(finish.toolResults.map((result) => result.toolName)).toEqual(
      Array.from({ length: 7 }, () => "trend"),
    );
    expect(finish.toolResults[0]?.output).toEqual({
      loinc: "4548-4",
      unit: null,
      n: 0,
      first_at: null,
      last_at: null,
      slope_per_day: null,
      slope_unit: null,
      fitted_first: null,
      fitted_last: null,
    });

    const document = await finish.buildDocument();
    expect(audited).toEqual(["turn-1"]);
    expect([document.answer_class, document.abstained, document.next_step]).toEqual([
      "information",
      true,
      "more_data",
    ]);
  });

  test("a model error reaches onError with the error itself, and nothing else ends the turn", async () => {
    const failure = new Error("provider down");
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw failure;
      },
    });
    const { events, error } = await hookEvents(model);
    expect(events).toEqual(["error"]);
    expect(error).toBe(failure);
  });

  test("an error part mid-answer (a model out of time) ends the turn once, as an error", async () => {
    const timeout = new DOMException("The model stopped sending", "TimeoutError");
    const model = new MockLanguageModelV4({
      doStream: async () =>
        streamOf([
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: "Partly" },
          { type: "error", error: timeout },
        ]),
    });
    const events: HookEvent[] = [];
    const errors: unknown[] = [];
    const result = runTwinTurn(
      { model, tools: {}, mode: "synthetic", loadAudit: async () => [] },
      {
        turnId: "turn-timeout",
        messages: [{ role: "user", content: "Question" }],
        wearables: NO_WEARABLES,
      },
      {
        onFirstToken: () => void events.push("first-token"),
        onFinish: async () => void events.push("finish"),
        onError: async (error) => {
          events.push("error");
          errors.push(error);
        },
        onAbort: () => void events.push("abort"),
      },
    );
    await result.consumeStream({ onError: () => undefined });
    await Bun.sleep(20);
    expect(events).toEqual(["first-token", "error"]);
    expect(errors).toEqual([timeout]);
  });

  test("onAbort gets the text written so far, parsed, and a document (#373)", async () => {
    const controller = new AbortController();
    const model = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => ({
        stream: writesThenWaits("Written so far", abortSignal),
      }),
    });
    const stopped = await new Promise<TwinTurnStopped>((resolve, reject) => {
      const result = runTwinTurn(
        { model, tools: {}, mode: "synthetic", loadAudit: async () => [] },
        {
          turnId: "turn-stop",
          messages: [{ role: "user", content: "Question" }],
          wearables: NO_WEARABLES,
          abortSignal: controller.signal,
        },
        {
          onFirstToken: () => void setTimeout(() => controller.abort(), 10),
          onFinish: async () => reject(new Error("finished")),
          onError: async (error) => reject(error),
          onAbort: resolve,
        },
      );
      void result.consumeStream({ onError: () => undefined });
    });
    expect(stopped.text).toBe("Written so far");
    expect(stopped.parsed.answerText).toBe("Written so far");
    expect(stopped.toolResults).toEqual([]);
    expect((await stopped.buildDocument()).data_basis.tool_calls).toEqual([]);
  });

  test("an answer written beside a lookup is stored whole, not only the last step's", async () => {
    const calls = { count: 0 };
    const model = new MockLanguageModelV4({
      doStream: async () => {
        calls.count += 1;
        if (calls.count === 1) {
          return streamOf([
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Glucose was 80.78 mg/dL." },
            { type: "text-end", id: "t1" },
            ...toolCall("c1"),
          ]);
        }
        return streamOf([
          { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
        ]);
      },
    });
    const { finish } = await run(model);
    expect(calls.count).toBe(2);
    expect(finish.text).toBe("Glucose was 80.78 mg/dL.");
    expect(finish.parsed.answerText).toBe("Glucose was 80.78 mg/dL.");
    expect(finish.toolResults.map((result) => result.toolName)).toEqual(["trend"]);
  });

  test("text from every step is kept in order", async () => {
    const calls = { count: 0 };
    const model = new MockLanguageModelV4({
      doStream: async () => {
        calls.count += 1;
        return calls.count === 1
          ? streamOf([
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: "Looking it up. " },
              { type: "text-end", id: "t1" },
              ...toolCall("c1"),
            ])
          : streamOf(text("Done"));
      },
    });
    const { finish } = await run(model);
    expect(finish.text).toBe("Looking it up. \nDone more");
  });

  /** Steps that each write `texts[i]`; every step but the last ends with a lookup. */
  const stepsModel = (texts: readonly string[]) => {
    const calls = { count: 0 };
    return new MockLanguageModelV4({
      doStream: async () => {
        const index = calls.count;
        calls.count += 1;
        const words = texts[index] ?? "";
        const written =
          words === ""
            ? []
            : [
                { type: "text-start", id: `t${index}` },
                { type: "text-delta", id: `t${index}`, delta: words },
                { type: "text-end", id: `t${index}` },
              ];
        return index < texts.length - 1
          ? streamOf([...written, ...toolCall(`c${index}`)])
          : streamOf([
              ...written,
              { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
            ]);
      },
    });
  };

  test("a help marker opening the step after a lookup starts its own line, so it is found", async () => {
    const { finish } = await run(stepsModel(["Let me check.", "HELP: 143, 144, 112."]));
    expect(finish.text).toBe("Let me check.\nHELP: 143, 144, 112.");
    expect(finish.parsed.help).toBe(true);
  });

  test("the same with a step of lookups only between them", async () => {
    const { finish } = await run(
      stepsModel(["Let me check.", "", "HELP: 143, 144, 112."]),
    );
    expect(finish.text).toBe("Let me check.\nHELP: 143, 144, 112.");
    expect(finish.parsed.help).toBe(true);
  });

  test("an ordinary answer in two steps with a small-letter help line stays ordinary", async () => {
    const { finish } = await run(
      stepsModel([
        "I'll look up your HbA1c.",
        "## Answer\nYour HbA1c was 5.4 %.\n- Help: ask your doctor if it rises.",
      ]),
    );
    expect(finish.text).toBe(
      "I'll look up your HbA1c.\n## Answer\nYour HbA1c was 5.4 %.\n- Help: ask your doctor if it rises.",
    );
    expect(finish.parsed.help).toBe(false);
  });

  test("Stop keeps the text of earlier steps as well as the one being written", async () => {
    const controller = new AbortController();
    const calls = { count: 0 };
    const model = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => {
        calls.count += 1;
        if (calls.count === 1) {
          return streamOf([
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "First step. " },
            { type: "text-end", id: "t1" },
            ...toolCall("c1"),
          ]);
        }
        return {
          stream: new ReadableStream({
            start: (stream) => {
              stream.enqueue({ type: "text-start", id: "t2" } as never);
              stream.enqueue({ type: "text-delta", id: "t2", delta: "Second" } as never);
              abortSignal?.addEventListener("abort", () =>
                stream.error(abortSignal.reason),
              );
            },
          }),
        };
      },
    });
    const stopped = await new Promise<TwinTurnStopped>((resolve, reject) => {
      const result = runTwinTurn(
        {
          model,
          tools: createChatTools(
            { actor: "test", sessionId: "turn-stop-steps", mode: "synthetic" },
            { query: ports },
          ),
          mode: "synthetic",
          loadAudit: async () => [],
        },
        {
          turnId: "turn-stop-steps",
          messages: [{ role: "user", content: "Question" }],
          wearables: NO_WEARABLES,
          abortSignal: controller.signal,
        },
        {
          onFirstToken: () => {
            if (calls.count === 2) setTimeout(() => controller.abort(), 10);
          },
          onFinish: async () => reject(new Error("finished")),
          onError: async (error) => reject(error),
          onAbort: resolve,
        },
      );
      void result.consumeStream({ onError: () => undefined });
    });
    // Live text joins the steps as the stored text does.
    expect(stopped.text).toBe("First step. \nSecond");
    expect(stopped.toolResults.map((result) => result.toolName)).toEqual(["trend"]);
  });

  test("an abort reported as an error keeps the finished steps' tool results (#373)", async () => {
    const controller = new AbortController();
    const calls = { count: 0 };
    const model = new MockLanguageModelV4({
      doStream: async () => {
        calls.count += 1;
        if (calls.count === 1) return streamOf(toolCall("c1"));
        return streamOf([
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: "Written so far" },
          { type: "error", error: new Error("provider says aborted") },
        ]);
      },
    });
    const stopped = await new Promise<TwinTurnStopped>((resolve, reject) => {
      const result = runTwinTurn(
        {
          model,
          tools: createChatTools(
            { actor: "test", sessionId: "turn-error", mode: "synthetic" },
            { query: ports },
          ),
          mode: "synthetic",
          loadAudit: async () => [],
        },
        {
          turnId: "turn-error",
          messages: [{ role: "user", content: "Question" }],
          wearables: NO_WEARABLES,
          abortSignal: controller.signal,
        },
        {
          onFirstToken: () => controller.abort(),
          onFinish: async () => reject(new Error("finished")),
          onError: async (error) => reject(error),
          onAbort: resolve,
        },
      );
      void result.consumeStream({ onError: () => undefined });
    });
    expect(stopped.toolResults.map((result) => result.toolName)).toEqual(["trend"]);
  });

  test("an aborted signal reaches onAbort, not onFinish", async () => {
    const controller = new AbortController();
    const model = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => {
        controller.abort(new DOMException("time limit", "TimeoutError"));
        return { stream: abortableSilence(abortSignal) };
      },
    });
    const { events } = await hookEvents(model, controller.signal);
    expect(events).toEqual(["abort"]);
  });

  test("the document takes this turn's collected sources and empties the collector", async () => {
    recordKnowledgeTurn("turn-1", [CITATION]);
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const { finish } = await run(model);

    const document = await finish.buildDocument();
    expect(document.data_basis.sources.knowledge).toEqual([CITATION]);
    expect(drainKnowledgeTurn("turn-1")).toEqual({ sources: [] });
  });
});

describe("runTwinTurn at an effort (#366)", () => {
  // A model that calls a tool whenever it is offered one.
  const eager = () =>
    new MockLanguageModelV4({
      doStream: async ({ tools }) =>
        streamOf(
          (tools ?? []).length === 0 ? text("Answer") : toolCall(`call-${Math.random()}`),
        ),
    });

  test("the last step loses its tools at the step limit it is given", () => {
    expect([2, 3].map((step) => lastStepWithoutTools(step, 4))).toEqual([
      undefined,
      { activeTools: [] },
    ]);
    expect(lastStepWithoutTools(7)).toEqual({ activeTools: [] });
    expect(lastStepWithoutTools(6)).toBeUndefined();
  });

  test("Quick stops after four model calls and sends no thinking option", async () => {
    const model = eager();
    const quick = applyEffort("quick", { ollama: true, canThink: true });
    const { finish } = await run(model, quick);
    expect(model.doStreamCalls.length).toBe(4);
    expect(model.doStreamCalls.map((call) => call.providerOptions)).toEqual(
      Array.from({ length: 4 }, () => undefined),
    );
    expect(finish.text).toBe("Answer more");
  });

  test("Deep on a thinking model asks Ollama to think on every call, for twelve calls", async () => {
    const model = eager();
    const deep = applyEffort("deep", { ollama: true, canThink: true });
    await run(model, deep);
    expect(model.doStreamCalls.length).toBe(12);
    expect(model.doStreamCalls.map((call) => call.providerOptions)).toEqual(
      Array.from({ length: 12 }, () => ({ ollama: { think: true } })),
    );
  });

  test("the document records the effort and leaves the effort row out of tool calls", async () => {
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const ultra = applyEffort("ultra", { ollama: false, canThink: false });
    const { finish } = await run(model, ultra, [
      {
        seq: 1,
        tool: "chat.effort",
        args_sha256: "a".repeat(64),
        result_sha256: "b".repeat(64),
        row_count: 0,
        ts: "2026-10-31T10:00:00.000Z",
      },
    ]);
    const document = await finish.buildDocument();
    expect(document.effort).toEqual({
      level: "ultra",
      thinking: "provider-default",
      max_steps: 12,
      review: true,
    });
    expect(document.data_basis.tool_calls).toEqual([]);
  });

  test("a model that can see gets the images on the last question only, as file parts", async () => {
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const image: ChatImage = { mediaType: "image/jpeg", data: "/9j/4AAQ" };
    await run(model, null, [], [image]);
    const prompt = model.doStreamCalls[0]?.prompt.slice(1) ?? [];
    expect(prompt.map((message) => message.role)).toEqual(["user", "assistant", "user"]);
    const parts = (index: number) => {
      const content = prompt[index]?.content;
      return Array.isArray(content) ? content.map((part) => part.type) : content;
    };
    expect([parts(0), parts(2)]).toEqual([["text"], ["text", "file"]]);
    expect(prompt[2]?.content).toContainEqual(
      expect.objectContaining({ type: "file", mediaType: "image/jpeg" }),
    );
  });

  test("the images row records the turn and is not a data lookup", async () => {
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const { finish } = await run(model, null, [
      {
        seq: 1,
        tool: "chat.images",
        args_sha256: "a".repeat(64),
        result_sha256: "b".repeat(64),
        row_count: 1,
        ts: "2026-12-20T10:00:00.000Z",
      },
    ]);
    const document = await finish.buildDocument();
    expect(document.data_basis.tool_calls).toEqual([]);
  });

  test("the wearable sources row (#464) records the turn and is not a data lookup", async () => {
    const model = new MockLanguageModelV4({ doStream: async () => streamOf(text("Hi")) });
    const lookup = {
      seq: 2,
      tool: "wearable_coverage",
      args_sha256: "c".repeat(64),
      result_sha256: "d".repeat(64),
      row_count: 3,
      ts: "2026-10-31T10:00:01.000Z",
    };
    const { finish } = await run(
      model,
      applyEffort("balanced", { ollama: false, canThink: false }),
      [
        {
          seq: 1,
          tool: "wearable.sources.oura+whoop",
          args_sha256: "a".repeat(64),
          result_sha256: "b".repeat(64),
          row_count: 2,
          ts: "2026-10-31T10:00:00.000Z",
        },
        lookup,
      ],
    );
    expect((await finish.buildDocument()).data_basis.tool_calls).toEqual([lookup]);
  });
});

describe("two answers of one turn (#856)", () => {
  /** The turn's audit session, as both answers write to it. */
  const rows: ResponseToolCall[] = [];
  const tx = {
    $executeRaw: async () => 0,
    auditEvent: {
      findFirst: async () => {
        const last = rows.at(-1);
        return last === undefined
          ? null
          : { seq: BigInt(last.seq), hash: "0".repeat(64) };
      },
      create: async ({
        data,
      }: {
        data: { seq: bigint; tool: string; argsSha256: string; resultSha256: string };
      }) => {
        rows.push({
          seq: Number(data.seq),
          tool: data.tool,
          args_sha256: data.argsSha256,
          result_sha256: data.resultSha256,
          row_count: 1,
          ts: "2026-11-18T12:00:00.000Z",
        });
      },
    },
  } as unknown as AuditTransaction;

  /** A lookup that audits itself and collects a source, as the real ones do. */
  const lookup = (name: string) =>
    tool({
      description: "synthetic lookup",
      inputSchema: z.object({}),
      execute: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        await appendInTransaction(tx, {
          actor: "test",
          sessionId: "turn-856",
          subjectRef: null,
          tool: name,
          args: {},
          result: [name],
          rowCount: 1,
        });
        recordKnowledgeTurn("turn-856", [{ ...CITATION, id: name }]);
        return [name];
      },
    });

  /** Calls its one tool once, then answers. */
  const callsOnce = (name: string) => {
    let calls = 0;
    return new MockLanguageModelV4({
      doStream: async () =>
        streamOf(
          (calls += 1) > 1
            ? text("Done")
            : [
                { type: "tool-call", toolCallId: name, toolName: name, input: "{}" },
                {
                  type: "finish",
                  finishReason: { unified: "tool-calls", raw: "tool_calls" },
                  usage,
                },
              ],
        ),
    });
  };

  const answer = (answerId: string, name: string) =>
    new Promise<TwinTurnFinish>((resolve, reject) => {
      const result = runTwinTurn(
        {
          model: callsOnce(name),
          tools: { [name]: lookup(name) },
          mode: "synthetic",
          loadAudit: async () => [...rows],
        },
        {
          turnId: "turn-856",
          answerId,
          messages: [{ role: "user", content: "Latest glucose?" }],
          wearables: NO_WEARABLES,
        },
        {
          onFirstToken: () => undefined,
          onFinish: async (finish) => resolve(finish),
          onError: async (error) => reject(error),
          onAbort: () => reject(new Error("aborted")),
        },
      );
      void result.consumeStream();
    });

  test("each answer's document holds its own lookups and sources only", async () => {
    const [general, small] = await Promise.all([
      answer("agent:gp", "latest_glucose"),
      answer("qwen3:4b", "glucose_trend"),
    ]);
    const generalDocument = await general.buildDocument();
    const smallDocument = await small.buildDocument();

    expect(rows.map((row) => row.tool).sort()).toEqual([
      "glucose_trend",
      "latest_glucose",
    ]);
    expect(generalDocument.data_basis.tool_calls.map((row) => row.tool)).toEqual([
      "latest_glucose",
    ]);
    expect(smallDocument.data_basis.tool_calls.map((row) => row.tool)).toEqual([
      "glucose_trend",
    ]);
    expect(generalDocument.data_basis.sources.knowledge.map(({ id }) => id)).toEqual([
      "latest_glucose",
    ]);
    expect(smallDocument.data_basis.sources.knowledge.map(({ id }) => id)).toEqual([
      "glucose_trend",
    ]);
  });
});

describe("source ids under Evidence Used (#850)", () => {
  const HIT = {
    kind: "literature",
    id: "lit-sleep-PMC1234567.1",
    title: "A synthetic sleep study",
    year: 2024,
    pmcid: "PMC1234567",
    url: "https://example.org/PMC1234567",
  };
  const REPLY = [
    "## Evidence Used",
    "- [PMC1234567]",
    "- [made-up-guideline-2023]",
    "",
    "## Answer",
    "Sleep shortens with age [PMC1234567].",
  ].join("\n");

  test("only an id this turn's search returned is no key", async () => {
    // Searches first, then answers.
    let calls = 0;
    const model = new MockLanguageModelV4({
      doStream: async () =>
        streamOf(
          (calls += 1) > 1
            ? [
                { type: "text-start", id: "t" },
                { type: "text-delta", id: "t", delta: REPLY },
                { type: "text-end", id: "t" },
                { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
              ]
            : [
                {
                  type: "tool-call",
                  toolCallId: "lit-1",
                  toolName: "literature_search",
                  input: JSON.stringify({ query: "sleep and age" }),
                },
                {
                  type: "finish",
                  finishReason: { unified: "tool-calls", raw: "tool_calls" },
                  usage,
                },
              ],
        ),
    });
    const parsed = await new Promise<TwinTurnFinish["parsed"]>((resolve, reject) => {
      const result = runTwinTurn(
        {
          model,
          tools: {
            literature_search: tool({
              description: "synthetic literature search",
              inputSchema: z.object({ query: z.string() }),
              execute: async () => [HIT],
            }),
          },
          mode: "synthetic",
          loadAudit: async () => [],
        },
        {
          turnId: "turn-850",
          messages: [{ role: "user", content: "Does sleep change with age?" }],
          wearables: NO_WEARABLES,
        },
        {
          onFirstToken: () => undefined,
          onFinish: async (finish) => resolve(finish.parsed),
          onError: async (error) => reject(error),
          onAbort: () => reject(new Error("aborted")),
        },
      );
      void result.consumeStream();
    });
    expect(parsed.hallucinatedKeys).toEqual(["made-up-guideline-2023"]);
  });
});
