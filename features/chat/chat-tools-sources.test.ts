import { describe, expect, test } from "bun:test";

import { MockLanguageModelV4 } from "ai/test";

import { gbdSource } from "@/infrastructure/gbd-source";
import { tableView } from "@/infrastructure/chat-view";
import {
  ALL_KNOWLEDGE_SOURCES,
  disabledFromStored,
} from "@/infrastructure/knowledge-sources";
import type { GbdEstimatePorts } from "@/packages/query-tools/gbd-estimate";
import type { ImportedToolDeps } from "@/packages/query-tools/imported-tools";
import type { QueryToolPorts } from "@/packages/query-tools/ports";

import { createChatTools, createTurnTools, forSources } from "./chat-tools";
import { runTwinTurn } from "./run-twin-turn";

/**
 * Source choices from /start against the real chat tool set: every
 * tool has an owning source, and a source turned off never reaches the model.
 * Fake model and fake query ports only.
 */

const ports: QueryToolPorts = {
  findSubject: async () => null,
  findCohortObservations: async () => [],
  findObservations: async () => [],
  appendAudit: async () => undefined,
};

const SCOPE = { actor: "test", sessionId: "turn-src", mode: "synthetic" } as const;
const PERSONAL = { actor: "test", sessionId: "turn-src", mode: "personal" } as const;
const NO_WEARABLES = { oura: null, whoop: null, googleHealth: null, vitronic: null };

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const answer = () => ({
  stream: new ReadableStream({
    start: (controller) => {
      [
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: "ok" },
        { type: "text-end", id: "t" },
        { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
      ].forEach((part) => controller.enqueue(part as never));
      controller.close();
    },
  }),
});

const sentTo = async (
  disabled: Parameters<typeof forSources>[1],
  hasWearableNarrative = false,
) => {
  const model = new MockLanguageModelV4({ doStream: async () => answer() });
  const { tools, offeredTools } = forSources(
    createChatTools(SCOPE, { query: ports, hasWearableNarrative }),
    disabled,
  );
  await new Promise<void>((resolve, reject) => {
    const result = runTwinTurn(
      { model, tools, offeredTools, mode: "synthetic", loadAudit: async () => [] },
      {
        turnId: "turn-src",
        messages: [{ role: "user", content: "Question" }],
        wearables: NO_WEARABLES,
      },
      {
        onFirstToken: () => undefined,
        onFinish: async () => resolve(),
        onError: async (error) => reject(error),
        onAbort: () => reject(new Error("aborted")),
      },
    );
    void result.consumeStream();
  });
  const call = model.doStreamCalls[0];
  const system = call?.prompt[0];
  return {
    tools: (call?.tools ?? []).map((tool) => tool.name).sort(),
    system: system && system.role === "system" ? system.content : "",
  };
};

describe("chat tools and knowledge sources", () => {
  test("every chat tool but the view tools is owned by exactly one source", () => {
    const owned = ALL_KNOWLEDGE_SOURCES.flatMap((source) => source.tools);
    // The genome and imported-data tools are owned too, but only a turn their
    // policies permit gets them; gbd_profile only a skill turn that lists it.
    expect([...owned, "show_view", "list_views", "open_view"].sort()).toEqual(
      [
        ...Object.keys(createChatTools(SCOPE, { query: ports })),
        "dna_ask",
        "gbd_estimate",
        "gbd_profile",
        "genome_report",
        "genome_variants",
        "imported_conditions",
        "imported_datasets",
        "imported_latest",
        "imported_medications",
        "imported_table",
        "imported_trend",
      ].sort(),
    );
    expect(new Set(owned).size).toBe(owned.length);
  });

  test("turning guidelines off removes guideline_search from what the model gets", async () => {
    const all = await sentTo([]);
    const withoutGuidelines = await sentTo(["guidelines"]);
    expect(all.tools).toContain("guideline_search");
    expect(withoutGuidelines.tools).toEqual(
      all.tools.filter((name) => name !== "guideline_search"),
    );
    expect(all.system).toContain("`guideline_search` gives guideline passages");
    expect(withoutGuidelines.system).not.toContain("guideline_search");
  });

  test("a personal request never gets the remote GBD server's tool", () => {
    const names = (scope: typeof SCOPE | typeof PERSONAL, wearables: boolean) =>
      Object.keys(
        createChatTools(scope, { query: ports, hasWearableNarrative: wearables }),
      ).sort();
    expect(names(SCOPE, false)).toContain("gbd_population");
    expect(names(SCOPE, true)).not.toContain("gbd_population");
    expect(names(PERSONAL, false)).not.toContain("gbd_population");
    expect(names(SCOPE, true)).toEqual(
      names(SCOPE, false).filter((name) => name !== "gbd_population"),
    );
  });

  test("the prompt does not name a withheld tool", async () => {
    const { tools, system } = await sentTo([], true);
    expect(tools).not.toContain("gbd_population");
    expect(system).not.toContain("gbd_population");
    expect(system).toContain("`guideline_search` gives guideline passages");
  });

  test("turning cohort records off also removes the analytics tools", async () => {
    const { tools } = await sentTo(["cohort-records"]);
    expect(tools).toEqual([
      "cross_source_compare",
      "gbd_population",
      "guideline_search",
      "hrv_trend",
      "knowledge_search",
      "list_views",
      "open_view",
      "resting_hr_trend",
      "show_view",
      "sleep_summary",
      "training_load",
    ]);
  });

  test("turning the wearable source off removes the four wearable tools only", async () => {
    const { tools } = await sentTo(["wearable-analytics"]);
    expect(
      [
        "sleep_summary",
        "hrv_trend",
        "resting_hr_trend",
        "training_load",
        "cross_source_compare",
      ].filter((name) => tools.includes(name)),
    ).toEqual([]);
    expect(tools).toContain("trend");
  });
});

describe("the local GBD store (#387)", () => {
  const gbdLocal: GbdEstimatePorts = {
    catalog: async () => ({ locations: [], causes: [], risks: [], ages: [] }),
    findEstimates: async () => [],
    appendAudit: async () => undefined,
  };
  const names = (scope: typeof SCOPE | typeof PERSONAL, local?: GbdEstimatePorts) =>
    Object.keys(createChatTools(scope, { query: ports, gbdLocal: local })).filter(
      (name) => name.startsWith("gbd_"),
    );

  test("with estimates imported, both modes get gbd_estimate and not the remote tool", () => {
    expect(names(SCOPE, gbdLocal)).toEqual(["gbd_estimate"]);
    expect(names(PERSONAL, gbdLocal)).toEqual(["gbd_estimate"]);
  });

  test("without them the remote tool stays as before", () => {
    expect(names(SCOPE)).toEqual(["gbd_population"]);
    expect(names(PERSONAL)).toEqual([]);
  });

  test("turning the GBD source off removes gbd_estimate too", () => {
    const { tools } = forSources(createChatTools(SCOPE, { query: ports, gbdLocal }), [
      "gbd",
    ]);
    expect(Object.keys(tools).filter((name) => name.startsWith("gbd_"))).toEqual([]);
  });

  test("the switch on Settings and the tools of a turn agree on where figures come from", () => {
    // `gbdSource` decides whether the switch can be used; this asks the real
    // tool set for the same case, so neither can change alone.
    for (const scope of [SCOPE, PERSONAL]) {
      for (const imported of [true, false]) {
        const source = gbdSource({
          imported,
          remoteConfigured: true,
          dataMode: scope.mode,
        });
        const offered = names(scope, imported ? gbdLocal : undefined);
        expect(offered.includes("gbd_estimate")).toBe(source === "imported");
        expect(offered.includes("gbd_population")).toBe(source === "remote");

        const { tools } = forSources(
          createChatTools(scope, {
            query: ports,
            gbdLocal: imported ? gbdLocal : undefined,
          }),
          ["gbd"],
        );
        expect(Object.keys(tools).filter((name) => name.startsWith("gbd_"))).toEqual([]);
      }
    }
  });

  test("figures switched on while imported never bring the remote tool once they are gone", () => {
    const offered = (optedInSources: readonly string[], local?: GbdEstimatePorts) =>
      Object.keys(
        forSources(
          createChatTools(SCOPE, { query: ports, gbdLocal: local }),
          disabledFromStored({ optedInSources }),
        ).tools,
      ).filter((name) => name.startsWith("gbd_"));
    expect(offered(["gbd"], gbdLocal)).toEqual(["gbd_estimate"]);
    expect(offered(["gbd"])).toEqual([]);
    expect(offered(["gbd", "gbd-online"])).toEqual(["gbd_population"]);
  });

  test("gbd_profile (#403) is built only for a skill that lists it, with estimates imported", () => {
    const withSkill = (local?: GbdEstimatePorts) =>
      Object.keys(
        createChatTools(SCOPE, {
          query: ports,
          gbdLocal: local,
          skillTools: ["gbd_profile"],
        }),
      ).filter((name) => name.startsWith("gbd_"));
    expect(names(SCOPE, gbdLocal)).not.toContain("gbd_profile");
    expect(withSkill(gbdLocal)).toEqual(["gbd_estimate", "gbd_profile"]);
    expect(withSkill()).toEqual(["gbd_population"]);
    const { tools } = forSources(
      createChatTools(SCOPE, { query: ports, gbdLocal, skillTools: ["gbd_profile"] }),
      ["gbd"],
    );
    expect(Object.keys(tools)).not.toContain("gbd_profile");
  });

  test("the /profile skill turn gets gbd_profile and the view tools only", () => {
    const { tools } = createTurnTools(
      SCOPE,
      { query: ports, gbdLocal },
      {
        name: "profile",
        description: "A GBD profile.",
        tools: ["gbd_profile"],
        sources: ["gbd"],
        providers: ["ollama"],
        views: ["table", "map.choropleth"],
        instructions: "Synthetic skill instructions.",
      },
    );
    expect(Object.keys(tools).sort()).toEqual([
      "gbd_profile",
      "list_views",
      "open_view",
      "show_view",
    ]);
  });

  test("/profile in personal mode is not offered the person's own stored wearable views (#480)", async () => {
    const ownTable = tableView({
      spec: {
        measure: "sleep.score",
        label: "Sleep score",
        unit: null,
        window: { start: "2026-10-01", end: "2026-10-03" },
        subject: null,
        columns: [{ key: "value", label: "Value", format: "number" }],
        rows: [{ value: 77 }],
        total: 1,
      },
      sourceAuditIds: ["61"],
    });
    const cohortTable = tableView({
      spec: {
        measure: "8867-4",
        label: "Heart rate",
        unit: "/min",
        window: { start: "2026-10-01", end: "2026-10-03" },
        subject: "synthetic-subject-1",
        columns: [{ key: "value", label: "Value", format: "number" }],
        rows: [{ value: 61 }],
        total: 1,
      },
      sourceAuditIds: ["62"],
    });
    const profile = {
      name: "profile",
      description: "A GBD profile.",
      tools: ["gbd_profile"],
      sources: ["gbd"],
      providers: ["ollama"] as const,
      views: ["table", "map.choropleth"],
      instructions: "Synthetic skill instructions.",
    };
    const listed = async (sources: readonly string[]) => {
      const { tools } = createTurnTools(
        PERSONAL,
        {
          query: ports,
          gbdLocal,
          loadViews: async () => [
            { view: ownTable, modelName: "Model A", at: null },
            { view: cohortTable, modelName: "Model A", at: null },
          ],
        },
        { ...profile, sources: [...sources], providers: [...profile.providers] },
      );
      const output = (await tools.list_views?.execute?.(
        {},
        { toolCallId: "call-1", messages: [], context: {} },
      )) as { views: readonly { id: string }[] };
      return output.views.map((view) => view.id);
    };
    expect(await listed(["gbd"])).toEqual([cohortTable.id]);
    expect(await listed(["gbd", "wearable-context"])).toEqual([
      ownTable.id,
      cohortTable.id,
    ]);
  });
});

describe("imported-data tools", () => {
  const imported = (scope: typeof SCOPE | typeof PERSONAL): ImportedToolDeps => ({
    scope,
    permit: () => ({ ok: true }),
    ports: {
      listDatasets: async () => [],
      listSeries: async () => [],
      findLatest: async () => [],
      findSeries: async () => [],
      listTables: async () => [],
      readTableRows: async () => [],
      findConditions: async () => [],
      findMedications: async () => [],
      appendAudit: async () => undefined,
    },
  });
  const IMPORTED = [
    "imported_datasets",
    "imported_latest",
    "imported_trend",
    "imported_table",
    "imported_conditions",
    "imported_medications",
  ];
  const names = (scope: typeof SCOPE | typeof PERSONAL, deps?: ImportedToolDeps) =>
    Object.keys(createChatTools(scope, { query: ports, imported: deps }));

  test("a personal turn the policy allowed gets them", () => {
    expect(
      names(PERSONAL, imported(PERSONAL)).filter((name) => IMPORTED.includes(name)),
    ).toEqual(IMPORTED);
  });

  test("without their ports, or in a synthetic scope, there are none", () => {
    expect(names(PERSONAL).filter((name) => IMPORTED.includes(name))).toEqual([]);
    expect(
      names(SCOPE, imported(SCOPE)).filter((name) => IMPORTED.includes(name)),
    ).toEqual([]);
  });

  test("turning the imported-data source off removes them", () => {
    const { offeredTools } = forSources(
      createChatTools(PERSONAL, { query: ports, imported: imported(PERSONAL) }),
      ["imported-data"],
    );
    expect([...(offeredTools ?? [])].filter((name) => IMPORTED.includes(name))).toEqual(
      [],
    );
  });
});
