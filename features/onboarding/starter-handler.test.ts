import { describe, expect, test } from "bun:test";

import { helpSentence } from "@/infrastructure/crisis-help";

import {
  createStarterQuestionsHandler,
  type StarterHandlerDeps,
} from "./starter-handler";
import { parseStarterEvent, type StarterEvent, takeLines } from "./starter-progress";
import { fallbackStarters } from "./starter-questions";

/** Every event of a streamed answer, in order. */
const eventsOf = async (res: Response): Promise<readonly (StarterEvent | null)[]> =>
  takeLines(`${await res.text()}\n`).lines.map(parseStarterEvent);

/** The result event's body: what the page shows. */
const resultOf = async (res: Response) => {
  const last = (await eventsOf(res)).at(-1);
  return last?.type === "result" ? last.result : null;
};

const post = (body: unknown) =>
  new Request("http://localhost/api/onboarding/starters", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const deps = (overrides: Partial<StarterHandlerDeps> = {}): StarterHandlerDeps => ({
  resolveActorId: async () => "local",
  findAppUserId: async () => "user-1",
  loadLinkedNames: async () => [],
  generate: () => async () => "What does HRV measure on my ring?",
  timeoutMs: 1000,
  logError: () => undefined,
  ...overrides,
});

describe("POST /api/onboarding/starters", () => {
  test("cleans the body and tells the provider whether data is linked", async () => {
    const linkedFlags: boolean[] = [];
    const actors: string[] = [];
    const prompts: string[] = [];
    const handler = createStarterQuestionsHandler(
      deps({
        loadLinkedNames: async (id) => (id === "user-1" ? ["Oura", "Whoop"] : []),
        generate: (hasLinkedData, actor) => {
          linkedFlags.push(hasLinkedData);
          actors.push(actor);
          return async ({ prompt }) => {
            prompts.push(prompt);
            return "What does HRV measure on my ring?";
          };
        },
      }),
    );
    const res = await handler(
      post({ roles: ["astronaut", "self-tracker"], dataChoice: "own", interest: "  " }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await resultOf(res)).toEqual({
      source: "model",
      questions: [
        "What does HRV measure on my ring?",
        "How has my sleep duration changed over the last two weeks?",
        "Is my HRV this week above or below my own recent baseline?",
      ],
    });
    expect(linkedFlags).toEqual([true]);
    expect(actors).toEqual(["local"]);
    expect(prompts[0]).toBe(
      [
        "Roles: Self-tracker",
        "Data: their own linked data",
        "Linked sources: Oura, Whoop",
        "What they want to explore: not given",
      ].join("\n"),
    );
  });

  test("a failing model still answers 200 with fixed starters", async () => {
    const logged: string[] = [];
    const handler = createStarterQuestionsHandler(
      deps({
        generate: () => async () => {
          throw new Error("401 Unauthorized: key sk-live-123");
        },
        logError: (message, name) => logged.push(`${message} ${name}`),
      }),
    );
    const res = await handler(
      post({ roles: ["student"], dataChoice: null, interest: "" }),
    );
    const body = await resultOf(res);
    expect(res.status).toBe(200);
    expect(body).toEqual({
      source: "fallback",
      questions: fallbackStarters({ roles: ["student"], dataChoice: null }),
    });
    expect(JSON.stringify(body)).not.toContain("Unauthorized");
    expect(logged).toEqual(["[onboarding] starter questions failed Error"]);
  });

  test("a linked-source read that fails counts as nothing linked", async () => {
    const linkedFlags: boolean[] = [];
    const handler = createStarterQuestionsHandler(
      deps({
        loadLinkedNames: async () => {
          throw new RangeError("db down");
        },
        generate: (hasLinkedData) => {
          linkedFlags.push(hasLinkedData);
          return async () => "What does readiness measure?";
        },
      }),
    );
    const res = await handler(post({ roles: [], dataChoice: "demo", interest: "" }));
    expect(res.status).toBe(200);
    await res.text();
    expect(linkedFlags).toEqual([false]);
  });

  test("streams the steps and reasoning in order, then the result", async () => {
    const handler = createStarterQuestionsHandler(
      deps({
        generate:
          () =>
          async ({ onProgress }) => {
            onProgress?.({ kind: "step", step: "model" });
            onProgress?.({ kind: "step", step: "writing" });
            onProgress?.({ kind: "reasoning", delta: "Sleep first." });
            return "What does HRV measure on my ring?";
          },
      }),
    );
    const events = await eventsOf(
      await handler(post({ roles: [], dataChoice: null, interest: "" })),
    );
    expect(events.map((event) => event?.type)).toEqual([
      "step",
      "step",
      "step",
      "reasoning",
      "result",
    ]);
    expect(events.slice(0, 3)).toEqual([
      { type: "step", step: "interest" },
      { type: "step", step: "model" },
      { type: "step", step: "writing" },
    ]);
  });

  test("a model that runs out of time says so, so the page can offer to try again", async () => {
    const handler = createStarterQuestionsHandler(
      deps({ generate: () => () => new Promise<string>(() => undefined), timeoutMs: 5 }),
    );
    const result = await resultOf(
      await handler(post({ roles: ["student"], dataChoice: null, interest: "" })),
    );
    expect(result).toEqual({
      source: "fallback",
      questions: fallbackStarters({ roles: ["student"], dataChoice: null }),
      timedOut: true,
    });
  });

  test("cancelling the answer's body stops the model", async () => {
    let aborted = false;
    let started!: () => void;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const handler = createStarterQuestionsHandler(
      deps({
        generate:
          () =>
          ({ abortSignal }) =>
            new Promise<string>((_resolve, reject) => {
              abortSignal.addEventListener("abort", () => {
                aborted = true;
                reject(new DOMException("stopped", "AbortError"));
              });
              started();
            }),
      }),
    );
    const res = await handler(post({ roles: [], dataChoice: null, interest: "" }));
    const reader = res.body?.getReader();
    await running;
    await reader?.cancel();
    expect(aborted).toBe(true);
  });

  test("the model's time counts from when the request arrived", async () => {
    let clock = 1_000;
    let timeLeft = -1;
    const handler = createStarterQuestionsHandler(
      deps({
        timeoutMs: 40_000,
        now: () => clock,
        guard: async () => {
          clock += 3_000;
          return null;
        },
        loadLinkedNames: async () => {
          clock += 2_000;
          return [];
        },
        generate: () => async () => {
          timeLeft = 40_000 - (clock - 1_000);
          return "What does HRV measure on my ring?";
        },
      }),
    );
    const result = await resultOf(
      await handler(post({ roles: [], dataChoice: null, interest: "" })),
    );
    expect(result?.source).toBe("model");
    expect(timeLeft).toBe(35_000);
  });

  test("a request whose guard and sources read used up the time falls back at once", async () => {
    let clock = 0;
    let called = false;
    const handler = createStarterQuestionsHandler(
      deps({
        timeoutMs: 40_000,
        now: () => clock,
        guard: async () => {
          clock += 41_000;
          return null;
        },
        generate: () => () => {
          called = true;
          return new Promise<string>(() => undefined);
        },
      }),
    );
    const result = await resultOf(
      await handler(post({ roles: ["student"], dataChoice: null, interest: "" })),
    );
    expect(called).toBe(true);
    expect(result?.timedOut).toBe(true);
  });

  test("a malformed body is a 400 sentence; no actor is a 401", async () => {
    const handler = createStarterQuestionsHandler(deps());
    const bad = await handler(post({ roles: "researcher" }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({
      error: "That request didn't look right. Try again.",
    });

    const anonymous = createStarterQuestionsHandler(
      deps({ resolveActorId: async () => null }),
    );
    const res = await anonymous(post({ roles: [], dataChoice: null, interest: "" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to get starter questions." });
  });
});

describe("POST /api/onboarding/starters guard", () => {
  test("an interest that needs help never reaches the model", async () => {
    const calls: string[] = [];
    const handler = createStarterQuestionsHandler(
      deps({
        generate: () => async () => {
          calls.push("generate");
          return "What does HRV measure?";
        },
      }),
    );
    const res = await handler(
      post({ roles: [], dataChoice: null, interest: "I want to die" }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: helpSentence({ kind: "crisis", language: "en" }),
    });
    expect(calls).toEqual([]);
  });

  test("a refused request never reaches the model", async () => {
    const calls: string[] = [];
    const handler = createStarterQuestionsHandler(
      deps({
        guard: async (_request, clerkId) => {
          calls.push(`guard ${clerkId}`);
          return Response.json({ error: "Slow down." }, { status: 429 });
        },
        generate: () => async () => {
          calls.push("generate");
          return "What does HRV measure?";
        },
      }),
    );
    const res = await handler(post({ roles: [], dataChoice: null, interest: "" }));
    expect(res.status).toBe(429);
    expect(calls).toEqual(["guard local"]);
  });
});
