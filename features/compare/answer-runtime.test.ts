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
// The answer stops here, before its stream port. Bun does not always carry a
// module mock to a module another file loaded under its own mock of the same
// module: after chat-route-data-mode.test.ts, a mocked streamModelResponse
// here was not the one called, and the real one waited on a local model
// until the 5 s timeout. Stopping one port earlier, at a module no other
// file mocks, means this test can never reach a real model.
const STOP = new Error("stop before the stream (synthetic)");
await mockModuleForFile("@/features/onboarding/onboarding-store", {
  loadChatDisabledSources: async () => {
    called.push("loadChatDisabledSources");
    return [];
  },
});
await mockModuleForFile("@/features/memory/note-store", {
  notesBeforeThread: async () => {
    called.push("notesBeforeThread");
    throw STOP;
  },
});
await mockModuleForFile("@/infrastructure/live-source-store", {
  loadLiveSources: async () => [],
});
await mockModuleForFile("@/packages/audit/append", {
  append: async () => undefined,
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
    await expect(startAnswer("actor-1", "user-synthetic-1", CALL)).rejects.toBe(STOP);
    expect(called).toEqual([
      "loadGenomeThread",
      "loadChatDisabledSources",
      "notesBeforeThread",
    ]);
  });
});
