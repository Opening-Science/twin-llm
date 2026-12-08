import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";

import type { ChatRequest } from "@/features/chat/chat-request";
import { moduleMocker } from "@/tests/support/mock-module";

// Loaded first, as another test file in the same run may have done.
import { startAnswer } from "./answer-runtime";

const CALL: ChatRequest = {
  modelId: "qwen3:4b",
  turnId: "turn-synthetic-1",
  messages: [{ role: "user", content: "How did the synthetic subject sleep?" }],
};

const called: string[] = [];

// Every mock below is registered after answer-runtime has loaded (#1023).
const mockModuleForFile = moduleMocker({ mock, afterAll });
await mockModuleForFile("@/features/chat/load-genome-thread", {
  loadGenomeThread: async () => {
    called.push("loadGenomeThread");
    return { threadId: "thread-synthetic-1", usedGenome: false };
  },
});
await mockModuleForFile("@/infrastructure/genome-gate", {
  chatModelIsLocal: () => true,
});
await mockModuleForFile("@/features/chat/wearable-context", {
  loadWearableContext: async () => ({
    ouraSummary: null,
    whoopSummary: null,
    googleHealthSummary: null,
    vitronicSummary: null,
  }),
});
await mockModuleForFile("@/features/onboarding/onboarding-store", {
  loadDisabledSources: async () => [],
});
await mockModuleForFile("@/features/memory/note-store", {
  notesBeforeThread: async () => {
    called.push("notesBeforeThread");
    return [];
  },
});
await mockModuleForFile("@/infrastructure/live-source-store", {
  loadLiveSources: async () => [],
});
await mockModuleForFile("@/packages/audit/append", {
  append: async () => undefined,
});
await mockModuleForFile("@/features/chat/stream-model-response", {
  streamModelResponse: async () => {
    called.push("streamModelResponse");
    return new Response("streamed");
  },
});

const originalEnv = { ...process.env };

beforeAll(async () => {
  Object.assign(process.env, {
    LOCAL_MVP: "true",
    AUTH_DISABLED: "true",
    LLM_PROVIDER: "ollama",
    DATA_MODE: "synthetic",
    DATABASE_URL: "postgresql://synthetic@localhost:1/none",
  });
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
});

afterAll(async () => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) Reflect.deleteProperty(process.env, key);
  }
  Object.assign(process.env, originalEnv);
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
});

describe("answer runtime ports (#1023)", () => {
  test("a module mocked after the runtime loaded is the one it calls", async () => {
    const response = await startAnswer("actor-1", "user-synthetic-1", CALL);
    expect(await response.text()).toBe("streamed");
    expect(called).toEqual([
      "loadGenomeThread",
      "notesBeforeThread",
      "streamModelResponse",
    ]);
  });
});
