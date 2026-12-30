import { describe, expect, test } from "bun:test";

import type { CatalogAgent, CatalogModel } from "@/infrastructure/model-catalog";

import { createScheduledTurn } from "./scheduled-turn";

const MODEL: CatalogModel = {
  id: "qwen3:4b",
  name: "Qwen3 4B",
  provider: "Ollama",
  providerId: "ollama",
  contextTokens: 16_384,
};

const SLEEP: CatalogModel = {
  ...MODEL,
  id: "agent:sleep",
  name: "Sleep",
  agent: {
    id: "sleep",
    name: "Sleep",
    role: "A synthetic role.",
    skill: "sleep",
    baseModelId: MODEL.id,
    baseModelName: MODEL.name,
  },
};

describe("a scheduled turn", () => {
  test("asks for the person's own rows, names the task's row, and a refusal is its outcome", async () => {
    const asked: string[][] = [];
    const agents: (CatalogAgent | null)[] = [];
    const run = createScheduledTurn({
      catalog: async (appUserId, requested) => {
        asked.push([appUserId, requested]);
        return [SLEEP, MODEL];
      },
      provider: () => "ollama",
      writeTurn: async ({ plan }) => ({
        ok: true,
        threadId: "thread-synthetic-1",
        threadTitle: "A synthetic thread",
        turnId: "turn-synthetic-1",
        responses: plan.models.map((model) => ({
          id: "answer-synthetic-1",
          modelId: model.id,
          modelName: model.name,
        })),
      }),
      startAnswer: async (_actor, _user, _call, agent) => {
        agents.push(agent);
        return Response.json({ code: "specialists-switched-off" }, { status: 400 });
      },
      markFailed: async () => undefined,
      storedStatus: async () => "REFUSED",
      logError: () => undefined,
    });
    const outcome = await run({
      actorId: "actor-synthetic",
      appUserId: "user-synthetic",
      threadId: null,
      taskId: "task-synthetic-1",
      skill: "sleep",
      question: "How did I sleep?",
      modelId: "agent:sleep",
    });
    expect(asked).toEqual([["user-synthetic", "agent:sleep"]]);
    expect(agents.map((agent) => agent?.id)).toEqual(["sleep"]);
    expect(outcome.status).toBe("refused");
  });
});
