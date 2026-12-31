import { describe, expect, test } from "bun:test";

import { MockLanguageModelV4 } from "ai/test";

import { timeseriesView } from "@/infrastructure/chat-view";
import type { KnowledgeSourceId } from "@/infrastructure/knowledge-sources";
import type { AppendInput } from "@/packages/audit/append";
import type { QueryToolPorts } from "@/packages/query-tools/ports";

import { createStreamModelResponse } from "./create-stream-model-response";
import { createStartAnswer } from "./start-answer";
import { loadWearableContext } from "./wearable-context";

/**
 * The wearable switch ("Sleep, HRV, resting heart rate and workouts"), from
 * the person's choice to what the model receives. The real start, pipeline,
 * prompt and tools, with a fake model and synthetic readings.
 */

const DAY = "2026-10-15";
const window = { startDate: "2026-10-09", endDate: DAY };
const summary = (source: string, key: string, value: number) => ({
  window,
  narrative: `Synthetic ${source} window.`,
  metrics: [
    { key: `${key}.${DAY}`, label: `Synthetic ${source}`, value, unit: "x", date: DAY },
  ],
});

/** A sleep chart the thread showed while the switch was still on. */
const storedChart = timeseriesView({
  spec: {
    measure: "sleep.score",
    label: "Stored sleep score",
    unit: null,
    window: { start: "2026-10-01", end: "2026-10-03" },
    subject: null,
    points: [{ at: "2026-10-01T00:00:00.000Z", value: 7711 }],
  },
  sourceAuditIds: ["52"],
});

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const streamOf = (parts: readonly unknown[]) => ({
  stream: new ReadableStream<never>({
    start: (controller) => {
      for (const part of parts) controller.enqueue(part as never);
      controller.close();
    },
  }),
});

/** Asks one question with these sources off; the model first lists the thread's views. */
const ask = async (disabled: readonly KnowledgeSourceId[]) => {
  let calls = 0;
  const model = new MockLanguageModelV4({
    doStream: async () => {
      calls += 1;
      return calls === 1
        ? streamOf([
            { type: "tool-call", toolCallId: "c1", toolName: "list_views", input: "{}" },
            {
              type: "finish",
              finishReason: { unified: "tool-calls", raw: "tool_calls" },
              usage,
            },
          ])
        : streamOf([
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "ok" },
            { type: "text-end", id: "t" },
            { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
          ]);
    },
  });
  const audits: AppendInput[] = [];
  const appendAudit = async (input: AppendInput) => {
    audits.push(input);
    return { seq: BigInt(audits.length), hash: "h" };
  };
  const query: QueryToolPorts = {
    findSubject: async () => null,
    findCohortObservations: async () => [],
    findObservations: async () => [],
    appendAudit,
  };
  const loaded: string[] = [];
  const load =
    <T>(name: string, value: T) =>
    async (): Promise<T> => {
      loaded.push(name);
      return value;
    };
  const start = createStartAnswer({
    settings: () => ({
      dataMode: "personal",
      provider: "ollama",
      exoscalePersonalData: "off",
    }),
    chatIsLocal: () => true,
    loadGenomeThread: async () => ({ threadId: "thread-synthetic-1", usedGenome: false }),
    loadWearables: (mode, appUserId, off) =>
      loadWearableContext(
        mode,
        appUserId,
        {
          oura: load("oura", summary("Oura", "sleep.score", 8811)),
          whoop: load("whoop", summary("Whoop", "whoop.cycle.strain", 8822)),
          googleHealth: load("googleHealth", summary("Google", "google.steps", 8833)),
          vitronic: load("vitronic", null),
        },
        off,
      ),
    loadDisabledSources: async () => disabled,
    appendAudit,
    findSkill: async () => null,
    skillsSwitchedOff: async () => false,
    specialistsSwitchedOff: async () => false,
    stream: createStreamModelResponse({
      settings: () => ({ dataMode: "personal", provider: "ollama" }),
      chatIsLocal: () => true,
      resolveModel: () => model,
      genomeTools: () => undefined,
      variantTools: async () => undefined,
      importedTools: () => undefined,
      query,
      loadAudit: async () => [],
      store: {
        writeComplete: async () => undefined,
        writeStopped: async () => undefined,
        writeFailed: async () => undefined,
        markRefused: async () => undefined,
        loadViews: async () => [{ view: storedChart, modelName: "Model A", at: null }],
      },
      appendAudit,
      analytics: { answered: () => undefined, generation: async () => undefined },
    }),
    markRefused: async () => undefined,
  });
  const response = await start("user_synthetic_1", "app-user-synthetic-1", {
    modelId: "synthetic/model",
    turnId: "turn-synthetic-1",
    messages: [{ role: "user", content: "How did I sleep?" }],
  });
  await response.text();
  const [first, second] = model.doStreamCalls;
  return {
    loaded,
    audits: audits.map((input) => input.tool),
    /** Everything the model is given: the prompt with its messages, and the tools. */
    first: JSON.stringify([first?.prompt, first?.tools]),
    afterList: JSON.stringify(second?.prompt),
  };
};

/** As the prompt writes them. */
const READINGS = [
  "8,811 x",
  "8,822.0 x",
  "Synthetic Oura window",
  "Synthetic Whoop window",
  "Synthetic Google window",
];

describe("the wearable switch and what the model receives", () => {
  test("off: no reading is loaded, sent, audited or found in the thread's stored views", async () => {
    const off = await ask(["wearable-analytics"]);
    expect(off.loaded).toEqual(["vitronic"]);
    for (const reading of READINGS)
      expect(off.afterList + off.first).not.toContain(reading);
    expect(off.first).not.toContain("hrv_trend");
    expect(off.afterList).toContain("list_views");
    expect(off.afterList).not.toContain("Stored sleep score");
    expect(off.audits.filter((tool) => tool.startsWith("wearable"))).toEqual([]);
  });

  test("on, the default: the readings, the wearable tools and the stored chart are there", async () => {
    const on = await ask([]);
    expect(on.loaded).toEqual(["oura", "whoop", "googleHealth", "vitronic"]);
    for (const reading of READINGS) expect(on.first).toContain(reading);
    expect(on.first).toContain("hrv_trend");
    expect(on.afterList).toContain("Stored sleep score");
  });
});
