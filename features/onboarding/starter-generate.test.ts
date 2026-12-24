import { describe, expect, test } from "bun:test";

import {
  createStarterGenerate,
  type StarterStreamPart,
  starterDisclosure,
} from "./starter-generate";
import { parseStarterEvent, takeLines } from "./starter-progress";
import { createStarterQuestionsHandler } from "./starter-handler";

/** A model stream that sends these parts, then ends. */
const streamOf = (...parts: StarterStreamPart[]) => ({
  fullStream: (async function* () {
    yield* parts;
  })(),
});

const says = (text: string) => streamOf({ type: "text-delta", text });

const call = {
  system: "sys",
  prompt: "p",
  abortSignal: new AbortController().signal,
  typed: ["sleep after hard training days"],
};

describe("createStarterGenerate", () => {
  test("the model gets the person's own words as typed (#414)", async () => {
    const typed: unknown[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "personal",
      loadModelIds: async () => ["synthetic/model"],
      resolveModel: (modelId, options) => {
        typed.push(options.typed);
        return modelId;
      },
      recordSend: async () => undefined,
      streamText: () => says("ok"),
    });
    await generate(true, "user_synthetic_1")(call);
    expect(typed).toEqual([["sleep after hard training days"]]);
  });

  test("the model is resolved with what the request carries, for the disclosure ledger (#140)", async () => {
    const seen: unknown[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "personal",
      loadModelIds: async () => ["swiss-ai/Apertus-8B-Instruct-2509"],
      resolveModel: (modelId, options) => {
        seen.push(options.disclosure);
        return modelId;
      },
      recordSend: async () => undefined,
      streamText: () => says("ok"),
    });
    await generate(false, "user_synthetic_1")(call);
    expect(seen).toEqual([
      {
        actor: "user_synthetic_1",
        sessionId: "user_synthetic_1",
        threadId: null,
        purpose: "starter questions",
        categories: ["onboarding answers"],
        refs: [],
        synthetic: false,
      },
    ]);
    expect(starterDisclosure("local", "synthetic", false).synthetic).toBe(true);
    expect(starterDisclosure("local", "synthetic", true).synthetic).toBe(false);
  });

  test("passes hasLinkedData to the provider policy and uses the first model", async () => {
    const resolved: string[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["qwen3:8b", "gemma3:4b"],
      resolveModel: (modelId, { hasWearableNarrative }) => {
        resolved.push(`${modelId} ${String(hasWearableNarrative)}`);
        return modelId;
      },
      recordSend: async () => undefined,
      streamText: ({ model, system, prompt, maxRetries }) =>
        says(`${model}|${system}|${prompt}|${String(maxRetries)}`),
    });
    expect(await generate(true, "local")(call)).toBe("qwen3:8b|sys|p|0");
    expect(await generate(false, "local")(call)).toBe("qwen3:8b|sys|p|0");
    expect(resolved).toEqual(["qwen3:8b true", "qwen3:8b false"]);
  });

  test("records the send after the provider policy and before the model call", async () => {
    const steps: string[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["swiss-ai/Apertus-8B-Instruct-2509"],
      resolveModel: (modelId) => {
        steps.push("resolve");
        return modelId;
      },
      recordSend: async (input) => {
        steps.push(
          `audit ${input.actor} ${input.modelId} ${String(input.hasWearableNarrative)}`,
        );
      },
      streamText: () => {
        steps.push("generate");
        return says("ok");
      },
    });
    expect(await generate(true, "user_synthetic_1")(call)).toBe("ok");
    expect(steps).toEqual([
      "resolve",
      "audit user_synthetic_1 swiss-ai/Apertus-8B-Instruct-2509 true",
      "generate",
    ]);
  });

  test("a refused provider is never audited and never called", async () => {
    const steps: string[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["synthetic-model"],
      resolveModel: (): string => {
        throw new Error("PROVIDER_NOT_PERMITTED_FOR_DATA_MODE");
      },
      recordSend: async () => {
        steps.push("audit");
      },
      streamText: () => {
        steps.push("generate");
        return says("never");
      },
    });
    await expect(generate(true, "local")(call)).rejects.toThrow(
      "PROVIDER_NOT_PERMITTED_FOR_DATA_MODE",
    );
    expect(steps).toEqual([]);
  });

  test("reports the model loading, then writing with its reasoning, and returns only the text", async () => {
    const progress: string[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["qwen3:8b"],
      resolveModel: (modelId) => modelId,
      recordSend: async () => undefined,
      streamText: () =>
        streamOf(
          { type: "start" },
          { type: "reasoning-delta", text: "They track sleep. " },
          { type: "reasoning-delta", text: "Ask about baselines." },
          { type: "text-delta", text: "What is my sleep baseline?" },
        ),
    });
    const text = await generate(
      false,
      "local",
    )({
      ...call,
      onProgress: (item) =>
        progress.push(item.kind === "step" ? `step ${item.step}` : `+${item.delta}`),
    });
    expect(text).toBe("What is my sleep baseline?");
    expect(progress).toEqual([
      "step model",
      "step writing",
      "+They track sleep. ",
      "+Ask about baselines.",
    ]);
  });

  test("a <think> block in the text is passed on as reasoning, without its tags", async () => {
    const reasoning: string[] = [];
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["qwen3:8b"],
      resolveModel: (modelId) => modelId,
      recordSend: async () => undefined,
      streamText: () =>
        streamOf(
          { type: "text-delta", text: "<think>Sleep and " },
          { type: "text-delta", text: "HRV.</think>\n" },
          { type: "text-delta", text: "How does my HRV follow my sleep?" },
        ),
    });
    const text = await generate(
      false,
      "local",
    )({
      ...call,
      onProgress: (item) => {
        if (item.kind === "reasoning") reasoning.push(item.delta);
      },
    });
    expect(reasoning.join("")).toBe("Sleep and HRV.");
    expect(text).toContain("How does my HRV follow my sleep?");
  });

  test("an error part from the stream is thrown, so the step falls back", async () => {
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => ["qwen3:8b"],
      resolveModel: (modelId) => modelId,
      recordSend: async () => undefined,
      streamText: () => streamOf({ type: "error", error: new RangeError("model gone") }),
    });
    await expect(generate(false, "local")(call)).rejects.toThrow("model gone");
  });

  test("no catalog is an error, which the starter step turns into fixed starters", async () => {
    const generate = createStarterGenerate({
      dataMode: () => "synthetic",
      loadModelIds: async () => null,
      resolveModel: () => "never",
      recordSend: async () => undefined,
      streamText: () => says("never"),
    });
    await expect(generate(false, "local")(call)).rejects.toThrow(
      "No model in the active catalog",
    );
  });
});

describe("starter questions with a failed audit write", () => {
  test("fall back to the fixed starters without calling the model", async () => {
    const steps: string[] = [];
    const logged: string[] = [];
    const handler = createStarterQuestionsHandler({
      resolveActorId: async () => "user_synthetic_1",
      findAppUserId: async () => "app-user-synthetic-1",
      loadLinkedNames: async () => ["Whoop"],
      generate: createStarterGenerate({
        dataMode: () => "synthetic",
        loadModelIds: async () => ["swiss-ai/Apertus-8B-Instruct-2509"],
        resolveModel: (modelId) => modelId,
        recordSend: async ({ actor }) => {
          steps.push(`audit ${actor}`);
          throw new Error("audit-down");
        },
        streamText: () => {
          steps.push("generate");
          return says("What does HRV measure on my ring?");
        },
      }),
      timeoutMs: 1000,
      logError: (message, name) => logged.push(`${message} ${name}`),
    });
    const response = await handler(
      new Request("http://localhost/api/onboarding/starters", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roles: ["student"], dataChoice: null, interest: "" }),
      }),
    );
    const lines = takeLines(await response.text()).lines.map(parseStarterEvent);
    const last = lines.at(-1);
    const body = last?.type === "result" ? last.result : { source: "none" };
    expect(response.status).toBe(200);
    expect(body.source).toBe("fallback");
    expect(steps).toEqual(["audit user_synthetic_1"]);
    expect(logged).toEqual(["[onboarding] starter questions failed Error"]);
    expect(JSON.stringify(body)).not.toContain("audit-down");
  });
});
