import { describe, expect, test } from "bun:test";

import { asSchema, type ToolSet } from "ai";

import { HEALTH_MAP_TOOLS, type HealthMapToolDeps } from "@/packages/health-map/ai-tools";
import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";
import { createRefLedger } from "@/packages/health-map/ref-ledger";
import { createProposalStore } from "@/packages/health-map/remember";
import type { QueryToolPorts } from "@/packages/query-tools/ports";

import { createChatTools, createTurnTools } from "./chat-tools";

/**
 * The health map's tools are off by default: without the `healthMap` option
 * the chat and the eval harness send exactly the tools they sent before, and
 * with it the existing tools are byte for byte the same, plus three.
 */

const ports: QueryToolPorts = {
  findSubject: async () => null,
  findCohortObservations: async () => [],
  findObservations: async () => [],
  appendAudit: async () => undefined,
};

const SYNTHETIC = { actor: "test", sessionId: "map", mode: "synthetic" } as const;
const PERSONAL = { actor: "test", sessionId: "map", mode: "personal" } as const;

const healthMap: HealthMapToolDeps = {
  map: syntheticPersonMap,
  proposals: createProposalStore(),
  refs: createRefLedger(),
  model: "test-model",
  today: () => "2026-12-24",
};

/** What the model is sent for each tool: name, description and input schema. */
const definitions = async (tools: ToolSet) =>
  Promise.all(
    Object.entries(tools)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(async ([name, t]) => ({
        name,
        description: t.description,
        input: await asSchema(t.inputSchema).jsonSchema,
      })),
  );

const without = (tools: ToolSet, names: readonly string[]): ToolSet =>
  Object.fromEntries(Object.entries(tools).filter(([name]) => !names.includes(name)));

describe("health map tools in the chat", () => {
  test("off by default: no map tool is offered", () => {
    const names = Object.keys(createChatTools(SYNTHETIC, { query: ports }));
    expect(names.length).toBeGreaterThan(0);
    for (const tool of HEALTH_MAP_TOOLS) expect(names).not.toContain(tool);
  });

  test("off by default in a turn, as the chat route and the eval harness build it", () => {
    const { tools, offeredTools } = createTurnTools(SYNTHETIC, { query: ports }, null);
    for (const tool of HEALTH_MAP_TOOLS) {
      expect(Object.keys(tools)).not.toContain(tool);
      expect(offeredTools.has(tool)).toBe(false);
    }
  });

  test("switched on, the existing tools are sent exactly as before, plus the three", async () => {
    const off = createChatTools(SYNTHETIC, { query: ports });
    const on = createChatTools(SYNTHETIC, { query: ports, healthMap });
    expect(Object.keys(on).sort()).toEqual(
      [...Object.keys(off), ...HEALTH_MAP_TOOLS].sort(),
    );
    expect(await definitions(without(on, HEALTH_MAP_TOOLS))).toEqual(
      await definitions(off),
    );
  });

  test("a personal scope never gets them", () => {
    const names = Object.keys(createChatTools(PERSONAL, { query: ports, healthMap }));
    for (const tool of HEALTH_MAP_TOOLS) expect(names).not.toContain(tool);
  });
});
