import { describe, expect, test } from "bun:test";

import { type AgentOffer } from "@/infrastructure/agents";
import {
  AUTO_MODEL_ID,
  autoAgentFor,
  type CatalogModel,
  findCatalogRow,
  withAgents,
} from "@/infrastructure/model-catalog";

import {
  answeringCatalogFor,
  listedCatalogFor,
  specialistsSwitchedOff,
} from "./specialists-switch";

const MODELS: readonly CatalogModel[] = ["qwen3:4b", "qwen3:8b"].map((id) => ({
  id,
  name: id,
  provider: "Ollama",
  providerId: "ollama",
  contextTokens: 16_384,
}));

const SKILLS: AgentOffer["skills"] = [
  { name: "sleep", providers: ["ollama"], sources: [], tools: ["sleep_summary"] },
  { name: "trainer", providers: ["ollama"], sources: [], tools: ["hrv_trend"] },
];

const CATALOG = withAgents(MODELS, {
  provider: "ollama",
  chatIsLocal: true,
  skills: SKILLS,
});

const ports = (off: boolean, catalog: readonly CatalogModel[] | null = CATALOG) => ({
  switchedOff: async () => off,
  catalog: async () => catalog,
});

const ids = (rows: readonly CatalogModel[] | null) => (rows ?? []).map(({ id }) => id);

const SLEEP_QUESTION = "How did I sleep last night?";

describe("specialistsSwitchedOff", () => {
  const LIMITS = { localOnly: false, appMode: false };
  const stored = (featureChoices: string[]) => ({
    findRow: async () => ({ featureChoices }),
    limits: () => LIMITS,
  });

  test("follows the person's choice, and the default when they made none", async () => {
    expect(await specialistsSwitchedOff("u1", stored(["specialists:off"]))).toBe(true);
    expect(await specialistsSwitchedOff("u1", stored(["specialists:on"]))).toBe(false);
    expect(await specialistsSwitchedOff("u1", stored([]))).toBe(false);
    expect(await specialistsSwitchedOff(null, stored(["specialists:off"]))).toBe(false);
  });

  test("a switch that cannot be read follows its default, which is on", async () => {
    const off = await specialistsSwitchedOff("u1", {
      findRow: async () => {
        throw new TypeError("connection refused");
      },
      limits: () => LIMITS,
      logError: () => undefined,
    });
    expect(off).toBe(false);
  });
});

describe("the Specialists switch and the model list", () => {
  test("on, nothing changes", async () => {
    expect(await listedCatalogFor("u1", SKILLS, ports(false))).toEqual(CATALOG);
    expect(await answeringCatalogFor("u1", SKILLS, [], ports(false))).toEqual(CATALOG);
  });

  test("off, the pickers list Auto and the models only", async () => {
    expect(ids(await listedCatalogFor("u1", SKILLS, ports(true)))).toEqual([
      AUTO_MODEL_ID,
      "qwen3:4b",
      "qwen3:8b",
    ]);
  });

  test("off, Auto answers a sleep question as General; on, as Sleep", async () => {
    const pick = async (off: boolean) => {
      const rows = await answeringCatalogFor("u1", SKILLS, [AUTO_MODEL_ID], ports(off));
      const agent = autoAgentFor(SLEEP_QUESTION, rows ?? []);
      return [agent?.id, agent?.skill, agent?.baseModelId];
    };
    expect(await pick(false)).toEqual(["sleep", "sleep", "qwen3:4b"]);
    expect(await pick(true)).toEqual(["gp", null, "qwen3:4b"]);
  });

  test("off, a specialist the turn names stays, so it is refused by name", async () => {
    const rows = await answeringCatalogFor("u1", SKILLS, ["agent:sleep"], ports(true));
    expect(ids(rows)).toEqual([
      AUTO_MODEL_ID,
      "agent:gp",
      "agent:sleep",
      "qwen3:4b",
      "qwen3:8b",
    ]);
    const pair = "agent:trainer@qwen3:4b";
    const paired = await answeringCatalogFor("u1", SKILLS, [pair], ports(true));
    expect(findCatalogRow(pair, paired ?? [])?.agent?.id).toBe("trainer");
    expect(ids(paired)).not.toContain("agent:sleep");
  });

  test("off, a plain model whose name ends like a specialist keeps none", async () => {
    const rows = await answeringCatalogFor("u1", SKILLS, ["qwen3:sleep"], ports(true));
    expect(ids(rows)).not.toContain("agent:sleep");
  });

  test("an old Auto answer is asked again as the specialist its heading names", () => {
    // The chat route reads the full list, so the answer's start refuses it by
    // name; General never answers under the heading "Auto → Sleep".
    expect(autoAgentFor(SLEEP_QUESTION, CATALOG, "Auto → Sleep")?.id).toBe("sleep");
    expect(autoAgentFor(SLEEP_QUESTION, CATALOG, "Auto → General")?.id).toBe("gp");
  });

  test("a list that cannot be reached stays null", async () => {
    expect(await listedCatalogFor("u1", SKILLS, ports(true, null))).toBeNull();
  });
});

describe("a server where no specialist can run", () => {
  const hosted = withAgents(MODELS, {
    provider: "openrouter",
    chatIsLocal: false,
    skills: SKILLS,
  });

  test("a stored off changes no list, since the switch cannot be used there", async () => {
    expect(ids(hosted)).toContain("agent:gp");
    expect(await listedCatalogFor("user", SKILLS, ports(true, hosted))).toEqual(hosted);
    expect(await answeringCatalogFor("user", SKILLS, [], ports(true, hosted))).toEqual(
      hosted,
    );
  });
});
