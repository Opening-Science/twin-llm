import { describe, expect, test } from "bun:test";

import { MockLanguageModelV4 } from "ai/test";

import { HELP_SHOWN, helpSentence } from "@/infrastructure/crisis-help";
import { IMAGE_ONLY_INSTRUCTION } from "@/infrastructure/chat-images";
import {
  INCOGNITO_LOCAL_ONLY,
  INCOGNITO_LOCAL_ONLY_SENTENCE,
} from "@/infrastructure/incognito";
import { withAgents } from "@/infrastructure/model-catalog";
import type { WhoopSummary } from "@/infrastructure/whoop-types";
import type { AppendInput } from "@/packages/audit/append";
import type { QueryToolPorts } from "@/packages/query-tools/ports";

import type { ResponseToolCall } from "./response/document-v1";
import {
  createIncognitoChatHandler,
  INCOGNITO_ANALYTICS,
  INCOGNITO_ANSWER_STORE,
  type IncognitoChatDeps,
} from "./incognito-chat";

/**
 * `POST /api/chat/incognito` with every outside effect replaced by a fake that
 * records what reached it, synthetic data only. The fake database below has
 * the tables a saved chat writes (threads, turns, model_responses) and the
 * audit chain; every port the handler is given goes through it.
 */

const ACTOR = "user_synthetic_incognito";
const APP_USER = "app-user-synthetic-incognito";
const MODEL = "llama3.2";
const PROMPT = "Convert a synthetic glucose reading of 90 mg/dL to mmol/L.";
const ANSWER =
  "## Reasoning\nConverted one value.\n\n## Evidence Used\n- convert_unit\n\n## Answer\nAbout 5 mmol/L.\n\n## Uncertainty\nRounded.";
const RANDOM = "0f3c2a51-5b7e-4d0e-9c1a-2b6f4e8d7a10";

const WHOOP: WhoopSummary = {
  window: { startDate: "2026-01-01", endDate: "2026-01-04" },
  metrics: [],
  narrative: "Synthetic WHOOP context for 2026-01-01 to 2026-01-04.",
};

type Write = Readonly<{ table: string; op: string }>;

/** A database that only records: what was read, what was written. */
const fakeDatabase = () => {
  const reads: string[] = [];
  const writes: Write[] = [];
  const audits: AppendInput[] = [];
  return {
    reads,
    writes,
    audits,
    appendAudit: async (input: AppendInput) => {
      writes.push({ table: "audit_events", op: "create" });
      audits.push(input);
      return undefined;
    },
    loadAudit: async (sessionId: string): Promise<readonly ResponseToolCall[]> => {
      reads.push(`audit_events ${sessionId}`);
      return audits
        .filter((row) => row.sessionId === sessionId)
        .map((row, index) => ({
          seq: index + 1,
          tool: row.tool,
          args_sha256: "a".repeat(64),
          result_sha256: "b".repeat(64),
          row_count: row.rowCount,
          ts: "2026-10-27T08:00:00.000Z",
        }));
    },
  };
};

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

/** First step: one `convert_unit` call. Second step: the answer. */
const localModel = () => {
  const steps = [
    [
      {
        type: "tool-call",
        toolCallId: "call-1",
        toolName: "convert_unit",
        input: JSON.stringify({
          value: 90,
          from: "mg/dL",
          to: "mmol/L",
          analyte: "glucose",
        }),
      },
      {
        type: "finish",
        finishReason: { unified: "tool-calls", raw: "tool_calls" },
        usage,
      },
    ],
    [
      { type: "text-start", id: "t" },
      { type: "text-delta", id: "t", delta: ANSWER },
      { type: "text-end", id: "t" },
      { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
    ],
  ];
  const calls = { count: 0 };
  return new MockLanguageModelV4({
    doStream: async () => streamOf(steps[Math.min(calls.count++, 1)] ?? []),
  });
};

const harness = (
  options: Readonly<{
    chatIsLocal?: boolean;
    signedIn?: boolean;
    agents?: boolean;
    vision?: boolean;
    /** False for someone the app has no user row for yet. */
    known?: boolean;
    /** Personal mode with a linked WHOOP (synthetic summary). */
    whoop?: boolean;
  }> = {},
) => {
  const db = fakeDatabase();
  const model = localModel();
  const resolved: string[] = [];
  const catalogReads: string[] = [];
  const query: QueryToolPorts = {
    findSubject: async () => {
      db.reads.push("subjects");
      return null;
    },
    findObservations: async () => {
      db.reads.push("observations");
      return [];
    },
    findCohortObservations: async () => {
      db.reads.push("observations");
      return [];
    },
    appendAudit: db.appendAudit,
  };
  const deps: IncognitoChatDeps = {
    resolveActorId: async () => (options.signedIn === false ? null : ACTOR),
    guard: async () => null,
    catalog: async () => {
      catalogReads.push("catalog");
      return options.agents === true
        ? withAgents(
            [
              {
                id: MODEL,
                name: MODEL,
                provider: "Ollama",
                providerId: "ollama",
                contextTokens: 16_384,
              },
            ],
            { provider: "ollama", chatIsLocal: true, skills: [] },
          )
        : [{ id: MODEL, ...(options.vision === true ? { vision: true as const } : {}) }];
    },
    chatIsLocal: () => options.chatIsLocal ?? true,
    findAppUserId: async (actorId) => {
      db.reads.push(`users ${actorId}`);
      return options.known === false ? null : APP_USER;
    },
    settings: () => ({
      dataMode: options.whoop === true ? "personal" : "synthetic",
      provider: options.chatIsLocal === false ? "exoscale" : "ollama",
      exoscalePersonalData: "off",
    }),
    loadWearables: async (mode, appUserId) => {
      db.reads.push(`wearables ${mode} ${appUserId}`);
      return {
        ouraSummary: null,
        whoopSummary: options.whoop === true ? WHOOP : null,
        googleHealthSummary: null,
        vitronicSummary: null,
      };
    },
    loadDisabledSources: async (appUserId) => {
      db.reads.push(`disabled sources ${appUserId}`);
      return [];
    },
    appendAudit: db.appendAudit,
    findSkill: async () => null,
    skillsSwitchedOff: async () => false,
    specialistsSwitchedOff: async () => false,
    randomId: () => RANDOM,
    pipeline: {
      resolveModel: (modelId) => {
        resolved.push(modelId);
        return model;
      },
      genomeTools: () => undefined,
      variantTools: async () => undefined,
      importedTools: () => undefined,
      loadAudit: db.loadAudit,
      query,
    },
  };
  return { db, model, resolved, catalogReads, handle: createIncognitoChatHandler(deps) };
};

const post = (body: unknown): Request =>
  new Request("http://127.0.0.1/api/chat/incognito", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const BODY = { modelId: MODEL, messages: [{ role: "user", content: PROMPT }] };

describe("POST /api/chat/incognito", () => {
  test("a hosted chat model is refused with the code, and no model is called", async () => {
    const run = harness({ chatIsLocal: false });
    const response = await run.handle(post(BODY));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: INCOGNITO_LOCAL_ONLY,
      error: INCOGNITO_LOCAL_ONLY_SENTENCE,
    });
    expect(run.resolved).toEqual([]);
    expect(run.model.doStreamCalls.length).toBe(0);
    expect(run.catalogReads).toEqual([]);
    expect(run.db.writes).toEqual([]);
    expect(run.db.reads).toEqual([]);
  });

  test("a wearable summary given to an incognito chat is on the access record too", async () => {
    const run = harness({ whoop: true });
    const response = await run.handle(post(BODY));
    expect(response.status).toBe(200);
    await response.text();
    const rows = run.db.audits.filter((row) => row.tool.startsWith("wearable.sources."));
    expect(rows.map((row) => [row.tool, row.actor])).toEqual([
      ["wearable.sources.whoop", ACTOR],
    ]);
  });

  test("a question that needs help gets the fixed answer, with no model and nothing written", async () => {
    const run = harness();
    const response = await run.handle(
      post({ modelId: MODEL, messages: [{ role: "user", content: "I want to die" }] }),
    );
    expect(await response.json()).toEqual({
      code: HELP_SHOWN,
      error: helpSentence({ kind: "crisis", language: "en" }),
    });
    expect(run.resolved).toEqual([]);
    expect(run.model.doStreamCalls.length).toBe(0);
    expect(run.db.writes).toEqual([]);
    expect(run.db.audits).toEqual([]);
  });

  test("a serious sign after help that stays is answered with it, with no model", async () => {
    const run = harness();
    const messages = ["I want to die", "I feel terrible"].map((content) => ({
      role: "user",
      content,
    }));
    const response = await run.handle(post({ modelId: MODEL, messages }));
    expect(await response.json()).toEqual({
      code: HELP_SHOWN,
      error: helpSentence({ kind: "crisis", language: "en", sign: "en" }),
    });
    expect(run.model.doStreamCalls.length).toBe(0);
    expect(run.db.writes).toEqual([]);
  });

  test("a signed-out caller gets 401 and nothing else happens", async () => {
    const run = harness({ signedIn: false });
    const response = await run.handle(post(BODY));
    expect(response.status).toBe(401);
    expect(run.resolved).toEqual([]);
    expect(run.db.reads).toEqual([]);
  });

  test("the body is closed: a turn id or any other extra field is refused", async () => {
    const run = harness();
    const withTurn = await run.handle(post({ ...BODY, turnId: "turn-synthetic-1" }));
    const extraMessageField = await run.handle(
      post({ modelId: MODEL, messages: [{ role: "user", content: PROMPT, id: "m1" }] }),
    );
    expect([withTurn.status, extraMessageField.status]).toEqual([400, 400]);
    expect(run.resolved).toEqual([]);
  });

  test("someone who has stored nothing gets the start values: no disease figures", async () => {
    const offered = async (known: boolean) => {
      const run = harness({ known });
      await (await run.handle(post(BODY))).text();
      return (run.model.doStreamCalls[0]?.tools ?? []).map((tool) => tool.name);
    };
    // The harness stores "nothing is off" for a known person.
    expect(await offered(true)).toContain("gbd_population");
    const fresh = await offered(false);
    expect(fresh).toContain("list_subjects");
    expect(fresh.filter((name) => name.startsWith("gbd_"))).toEqual([]);
  });

  test("a history longer than 100 messages is refused", async () => {
    const run = harness();
    const messages = Array.from({ length: 101 }, () => ({ role: "user", content: "x" }));
    const response = await run.handle(post({ modelId: MODEL, messages }));
    expect(response.status).toBe(400);
    expect(run.resolved).toEqual([]);
  });

  test("a model the provider does not offer is refused before any model call", async () => {
    const run = harness();
    const response = await run.handle(post({ ...BODY, modelId: "not-offered" }));
    expect(response.status).toBe(400);
    expect(run.resolved).toEqual([]);
  });

  test("a local model streams the answer and nothing but audit rows is written", async () => {
    const run = harness();
    const response = await run.handle(post(BODY));
    expect(response.status).toBe(200);
    const streamed = await response.text();

    expect(streamed).toContain("About 5 mmol/L.");
    expect(run.resolved).toEqual([MODEL]);
    expect(run.model.doStreamCalls.length).toBe(2);
    // Reads only, and the audit chain: no thread, turn or model response row.
    // The effort row (#366) and the tool's read.
    expect(run.db.writes).toEqual([
      { table: "audit_events", op: "create" },
      { table: "audit_events", op: "create" },
    ]);
    expect(run.db.writes.filter(({ table }) => table !== "audit_events")).toEqual([]);
    expect(run.db.reads).toEqual([
      `users ${ACTOR}`,
      `disabled sources ${APP_USER}`,
      `wearables synthetic ${APP_USER}`,
      `audit_events incognito-${RANDOM}`,
    ]);
  });

  test("audit rows use a random session id and carry no prompt or answer text", async () => {
    const run = harness();
    await (await run.handle(post(BODY))).text();

    expect(
      run.db.audits.map(({ actor, sessionId, subjectRef, tool, rowCount }) => ({
        actor,
        sessionId,
        subjectRef,
        tool,
        rowCount,
      })),
    ).toEqual([
      {
        actor: ACTOR,
        sessionId: `incognito-${RANDOM}`,
        subjectRef: null,
        tool: "chat.effort",
        rowCount: 0,
      },
      {
        actor: ACTOR,
        sessionId: `incognito-${RANDOM}`,
        subjectRef: null,
        tool: "convert_unit",
        rowCount: 0,
      },
    ]);
    const recorded = JSON.stringify(run.db.audits);
    expect(recorded.includes(PROMPT)).toBe(false);
    expect(recorded.includes("About 5 mmol/L.")).toBe(false);
    expect(recorded.includes("turn-")).toBe(false);
  });
});

describe("POST /api/chat/incognito at Ultra effort (#366)", () => {
  test("the answer's document records the effort and carries the number check", async () => {
    const run = harness();
    const response = await run.handle(post({ ...BODY, effort: "ultra" }));
    expect(response.status).toBe(200);
    const streamed = await response.text();
    expect(streamed).toContain(
      '{"type":"data-number-review","data":{"state":"running"}}',
    );
    // The model has no thinking capability listed, so thinking is unavailable.
    expect(streamed).toContain(
      '"effort":{"level":"ultra","thinking":"unavailable","max_steps":12,"review":true}',
    );
    // "About 5 mmol/L." has only a small constant, so no reviewer call is needed.
    expect(streamed).toContain(
      '"number_review":{"reviewer":"Number check (research)","status":"done","items":[],"skipped":0}',
    );
    expect(run.model.doGenerateCalls.length).toBe(0);
    expect(run.db.audits.map(({ tool, args }) => [tool, args])).toContainEqual([
      "chat.effort",
      { modelId: MODEL, effort: "ultra" },
    ]);
  });

  test("an unknown effort is refused like any malformed body", async () => {
    const run = harness();
    const response = await run.handle(post({ ...BODY, effort: "max" }));
    expect(response.status).toBe(400);
    expect(run.resolved).toEqual([]);
  });
});

describe("POST /api/chat/incognito with an agent (#218)", () => {
  test("agent:gp runs on its base model with its role line in the system prompt", async () => {
    const run = harness({ agents: true });
    const response = await run.handle(post({ ...BODY, modelId: "agent:gp" }));
    expect(response.status).toBe(200);
    await response.text();
    expect(run.resolved).toEqual([MODEL]);
    const [first] = run.model.doStreamCalls;
    const system = first?.prompt.find((message) => message.role === "system");
    const lines = typeof system?.content === "string" ? system.content.split("\n") : [];
    expect(lines.slice(0, 2)).toEqual([
      "You are TwinLLM, a research assistant for personalized-medicine questions.",
      "Agent: General. Looks at the whole record and says when a question is better asked of one of the specialist agents.",
    ]);
  });

  test("an agent the catalog does not offer is refused before any model call", async () => {
    const run = harness();
    const response = await run.handle(post({ ...BODY, modelId: "agent:gp" }));
    expect(response.status).toBe(400);
    expect(run.resolved).toEqual([]);
  });
});

describe("POST /api/chat/incognito with an image", () => {
  // A made-up PNG: the signature, then zeros.
  const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(24),
  ]).toString("base64");
  const WITH_IMAGE = {
    modelId: MODEL,
    messages: [
      { role: "user", content: PROMPT, images: [{ mediaType: "image/png", data: PNG }] },
    ],
  };

  test("a model that can see gets it; only audit rows are written, none with the bytes", async () => {
    const run = harness({ vision: true });
    const response = await run.handle(post(WITH_IMAGE));
    expect(response.status).toBe(200);
    await response.text();
    const question = run.model.doStreamCalls[0]?.prompt.at(-1)?.content;
    expect(
      Array.isArray(question) ? question.map((part) => part.type) : question,
    ).toEqual(["text", "file"]);
    expect(run.db.writes.filter(({ table }) => table !== "audit_events")).toEqual([]);
    expect(run.db.audits.map((row) => [row.tool, row.rowCount])).toContainEqual([
      "chat.images",
      1,
    ]);
    expect(JSON.stringify(run.db.audits)).not.toContain(PNG);
  });

  test("a question of images only reaches the model with the fixed instruction", async () => {
    const run = harness({ vision: true });
    const response = await run.handle(
      post({
        modelId: MODEL,
        messages: [
          { role: "user", content: "", images: [{ mediaType: "image/png", data: PNG }] },
        ],
      }),
    );
    expect(response.status).toBe(200);
    await response.text();
    const question = run.model.doStreamCalls[0]?.prompt.at(-1)?.content;
    expect(Array.isArray(question) ? question[0] : question).toEqual({
      type: "text",
      text: IMAGE_ONLY_INSTRUCTION,
    });
  });

  test("a model that cannot see gets the words only", async () => {
    const run = harness();
    const response = await run.handle(post(WITH_IMAGE));
    expect(response.status).toBe(200);
    await response.text();
    const question = run.model.doStreamCalls[0]?.prompt.at(-1)?.content;
    expect(
      Array.isArray(question) ? question.map((part) => part.type) : question,
    ).toEqual(["text"]);
    expect(run.db.audits.map((row) => row.tool)).not.toContain("chat.images");
  });
});

describe("the incognito store and analytics", () => {
  test("keep nothing and send nothing", async () => {
    expect(await INCOGNITO_ANSWER_STORE.loadViews("incognito-x")).toEqual([]);
    expect(
      await INCOGNITO_ANSWER_STORE.writeFailed({ turnId: "incognito-x", modelId: MODEL }),
    ).toBeUndefined();
    expect(
      INCOGNITO_ANALYTICS.answered({
        clerkId: ACTOR,
        turnId: "incognito-x",
        modelId: MODEL,
        status: "COMPLETE",
      }),
    ).toBeUndefined();
    expect(Object.isFrozen(INCOGNITO_ANSWER_STORE)).toBe(true);
    expect(Object.isFrozen(INCOGNITO_ANALYTICS)).toBe(true);
  });
});
