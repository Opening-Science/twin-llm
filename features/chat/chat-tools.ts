import "server-only";

import type { ToolSet } from "ai";

import { requestDataMode } from "@/infrastructure/data-mode-policy";
import {
  disabledToolNames,
  type KnowledgeSourceId,
  withoutDisabledTools,
} from "@/infrastructure/knowledge-sources";
import type { WearableSummaries } from "@/infrastructure/offered-keys";
import {
  type TurnSkill,
  WEARABLE_CONTEXT_SOURCE,
  withSkillTools,
} from "@/infrastructure/skill-gate";

import { createGbdEstimateTool } from "@/packages/gbd-local/ai-tools";
import { GBD_PROFILE_TOOL } from "@/packages/gbd-local/constants";
import { createGbdTools } from "@/packages/gbd-mcp/ai-tools";
import { createGuidelineTools } from "@/packages/guidelines/ai-tools";
import {
  createHealthMapTools,
  type HealthMapToolDeps,
} from "@/packages/health-map/ai-tools";
import { createKnowledgeTools } from "@/packages/knowledge/ai-tools";
import { createLiveSourceTools } from "@/packages/live-sources/ai-tools";
import type { LiveTurn } from "@/packages/live-sources/refusals";
import { literatureSourcesForAgent } from "@/packages/literature/specialties";
import { permitServerForDataMode } from "@/packages/mcp-client/policy";
import { findServer } from "@/packages/mcp-client/registry";
import { createImportedTools, createQueryTools } from "@/packages/query-tools/ai-tools";
import type { GbdEstimatePorts } from "@/packages/query-tools/gbd-estimate";
import type { ImportedToolDeps } from "@/packages/query-tools/imported-tools";
import type { GenomeVariantsDeps } from "@/packages/query-tools/imported-variants";
import type { QueryToolPorts } from "@/packages/query-tools/ports";
import type { SessionScope } from "@/packages/query-tools/scope";

import {
  createGenomeTools,
  createGenomeVariantTools,
  type GenomeToolDeps,
} from "./genome-tools";
import { createEstimateLedger, recordEstimates } from "./estimate-ledger";
import { createGbdProfileTool } from "./gbd-profile-tool";
import { loadThreadViews } from "./load-thread-views";
import { createShowViewTool } from "./show-view-tool";
import { createViewTools, type ViewToolDeps } from "./view-tools";

/** The source whose tools read a subject's records. */
const COHORT_RECORDS_SOURCE: KnowledgeSourceId = "cohort-records";

const NO_WEARABLES: WearableSummaries = {
  oura: null,
  whoop: null,
  googleHealth: null,
  vitronic: null,
};

/**
 * True when this request may use the named MCP server's tools. A personal
 * request (DATA_MODE=personal or wearable context) never reaches a remote
 * server; a server missing from the registry is never used.
 */
const mcpServerPermitted = (
  name: string,
  scope: SessionScope,
  hasWearableNarrative: boolean,
): boolean => {
  const server = findServer(name);
  return (
    server !== undefined &&
    permitServerForDataMode(server, requestDataMode(scope.mode, hasWearableNarrative)).ok
  );
};

/**
 * The factories behind the chat tools. Only `query` (for its four wearable
 * tools) and `showView` are handed the turn's wearable snapshots; every other
 * factory gets the scope (and query ports) alone. Tests pass spies here to
 * check that structurally.
 */
export type ChatToolFactories = Readonly<{
  query: typeof createQueryTools;
  showView: typeof createShowViewTool;
  views: typeof createViewTools;
  gbd: typeof createGbdTools;
  guidelines: typeof createGuidelineTools;
  knowledge: typeof createKnowledgeTools;
  live: typeof createLiveSourceTools;
}>;

const CHAT_TOOL_FACTORIES: ChatToolFactories = {
  query: createQueryTools,
  showView: createShowViewTool,
  views: createViewTools,
  gbd: createGbdTools,
  guidelines: createGuidelineTools,
  knowledge: createKnowledgeTools,
  live: createLiveSourceTools,
};

/**
 * Every tool a chat turn gets, in one place so the live tool-call smoke and the
 * eval harness send the same set. Tests pass fake query ports. Tools served by
 * a remote MCP server (GBD) are left out of a personal request.
 *
 * With `gbdLocal` (GBD results imported on this machine, #387) the turn gets
 * `gbd_estimate` in either data mode and the remote `gbd_population` is left
 * out: the local store is preferred, and one population tool keeps the
 * prompt small.
 *
 * `show_view` belongs to no source: it is how any answer shows a chart. It
 * reads cohort rows only while the cohort record tools are on, and wearable
 * readings only from the snapshots this turn already loaded, which synthetic
 * mode never does. It and the wearable query tools (`sleep_summary`,
 * `hrv_trend`, `resting_hr_trend`, `training_load`) are the only tools that
 * receive those snapshots.
 *
 * `list_views` and `open_view` read the views this thread already showed
 * (`thread-views.ts`); a synthetic request is not offered wearable ones.
 *
 * The GBD tools note their rows in a ledger for this turn
 * (`estimate-ledger.ts`), which `show_view` maps with `map.choropleth`.
 */
export const createChatTools = (
  scope: SessionScope,
  options?: Readonly<{
    query?: QueryToolPorts;
    hasWearableNarrative?: boolean;
    wearables?: WearableSummaries;
    disabledSources?: readonly KnowledgeSourceId[];
    /** View kinds `show_view` may draw (a skill's `views`); left out, every kind. */
    views?: readonly string[];
    /**
     * A skill's `sources`; left out, every source. Without `cohort-records`
     * `show_view` reads no subject, as the skill's tools read none.
     */
    sources?: readonly string[];
    loadViews?: ViewToolDeps["loadViews"];
    factories?: ChatToolFactories;
    /**
     * Ports for `genome_report` and `dna_ask`. Only the chat route passes them,
     * and only after the genome policy allowed this turn; a synthetic scope
     * never gets them. The eval tool list never includes them; training
     * includes them only for its synthetic `--genome` records.
     */
    genome?: GenomeToolDeps;
    /**
     * Ports for `genome_variants` (#307) over an imported VCF. Only the chat
     * route passes them, and only after the VCF permit allowed this turn
     * (#330: personal mode, Ollama on loopback) and the person has imported a
     * VCF (#399, `genome-variant-offer.ts`); a synthetic scope never gets them.
     */
    variants?: GenomeVariantsDeps;
    /**
     * Ports for the imported-data tools (#181). Only the chat route passes
     * them, and only after the imported-data policy allowed this turn
     * (personal mode, Ollama on loopback); a synthetic scope never gets them.
     */
    imported?: ImportedToolDeps;
    /**
     * The agent the turn runs as (`gp`, `diet`, ...), or null. `knowledge_search`
     * then also reads that agent's specialty literature, every specialty for the
     * General (`literatureSourcesForAgent`).
     */
    agent?: string | null;
    /**
     * The live public lookups (#6) this person switched on, and how the turn
     * runs. Only the chat route passes the switches; left out, or with none
     * on, no live tool is offered. Incognito chats and local-only mode never
     * offer one (`start-answer`, `incognito-chat`).
     */
    live?: LiveTurn;
    /**
     * Ports of the local GBD store (#387), passed only when estimates are
     * imported (`gbd-local-tool-deps.ts`). Left out, no `gbd_estimate`.
     */
    gbdLocal?: GbdEstimatePorts;
    /**
     * A skill's `tools`. `gbd_profile` (#403) is built only when they list
     * it and estimates are imported, so a turn without that skill never
     * carries its definition.
     */
    skillTools?: readonly string[];
    /**
     * The health map's tools (`open_map`, `connect_two_things`, `remember_it`),
     * over a synthetic person's map. Off by default: no caller passes this yet,
     * so the tool list and the prompt are unchanged. A personal scope never
     * gets them.
     */
    healthMap?: HealthMapToolDeps;
  }>,
) => {
  const make = options?.factories ?? CHAT_TOOL_FACTORIES;
  const hasWearableNarrative = options?.hasWearableNarrative ?? false;
  const estimates = createEstimateLedger();
  return {
    ...make.query(scope, options?.query, options?.wearables ?? NO_WEARABLES),
    ...make.showView({
      scope,
      ports: options?.query,
      wearables: options?.wearables ?? NO_WEARABLES,
      cohortRecords: !disabledToolNames(options?.disabledSources ?? []).has(
        "observations_for_subject",
      ),
      views: options?.views,
      skillRecords: options?.sources?.includes(COHORT_RECORDS_SOURCE) ?? true,
      estimates: estimates.recorded,
    }),
    ...make.views({
      scope,
      ports: options?.query,
      loadViews: options?.loadViews ?? loadThreadViews,
      // A skill that does not read wearables runs with them withheld (#480), so
      // it is not offered the person's own stored views either.
      personal:
        requestDataMode(scope.mode, hasWearableNarrative) === "personal" &&
        (options?.sources === undefined ||
          options.sources.includes(WEARABLE_CONTEXT_SOURCE)),
      views: options?.views,
    }),
    ...(options?.gbdLocal !== undefined
      ? recordEstimates(createGbdEstimateTool(scope, options.gbdLocal), estimates)
      : mcpServerPermitted("gbd", scope, hasWearableNarrative)
        ? recordEstimates(make.gbd(scope), estimates)
        : {}),
    ...(options?.gbdLocal !== undefined &&
    options.skillTools?.includes(GBD_PROFILE_TOOL) === true
      ? createGbdProfileTool({ scope, ports: options.gbdLocal, views: options.views })
      : {}),
    ...make.guidelines(scope),
    ...make.knowledge(scope, undefined, literatureSourcesForAgent(options?.agent)),
    ...(options?.genome !== undefined && scope.mode === "personal"
      ? createGenomeTools(options.genome)
      : {}),
    ...(options?.variants !== undefined && scope.mode === "personal"
      ? createGenomeVariantTools(options.variants)
      : {}),
    ...(options?.imported !== undefined && scope.mode === "personal"
      ? createImportedTools(options.imported)
      : {}),
    ...(options?.live !== undefined &&
    options.live.enabled.length > 0 &&
    !options.live.incognito
      ? make.live(scope, options.live)
      : {}),
    ...(options?.healthMap !== undefined && scope.mode === "synthetic"
      ? createHealthMapTools(options.healthMap)
      : {}),
  };
};

/**
 * The tools a turn actually gets once a user's source choices are applied,
 * and the names to give the system prompt. The prompt names only these, so it
 * never mentions a tool that was turned off or withheld for personal data;
 * with every tool present its text is unchanged.
 */
export const forSources = (
  tools: ToolSet,
  disabledSources: readonly KnowledgeSourceId[],
): Readonly<{ tools: ToolSet; offeredTools: ReadonlySet<string> | undefined }> => {
  const kept = withoutDisabledTools(tools, disabledSources);
  return {
    tools: kept,
    offeredTools: new Set(Object.keys(kept)),
  };
};

/**
 * The tools a skill turn keeps, after `forSources`: the skill's own list,
 * plus the view tools when it allows a kind `show_view` draws. Without a skill the
 * tools pass through unchanged. The prompt is told the same names.
 */
export const forSkill = (
  tools: ToolSet,
  skill: Pick<TurnSkill, "tools" | "views"> | null,
): Readonly<{ tools: ToolSet; offeredTools: ReadonlySet<string> }> => {
  const kept = skill === null ? tools : withSkillTools(tools, skill);
  return { tools: kept, offeredTools: new Set(Object.keys(kept)) };
};

type ChatToolOptions = NonNullable<Parameters<typeof createChatTools>[1]>;

/**
 * The tools one turn gets and the names its prompt is told: the chat tools
 * with the skill's views and sources, then the person's source choices, then
 * the skill's own list. The chat route (`create-stream-model-response.ts`) and
 * the eval harness's agent runs (#279) both build a turn's tools here.
 */
export const createTurnTools = (
  scope: SessionScope,
  options: Omit<ChatToolOptions, "views" | "sources" | "skillTools">,
  skill: TurnSkill | null,
): Readonly<{ tools: ToolSet; offeredTools: ReadonlySet<string> }> =>
  forSkill(
    forSources(
      createChatTools(scope, {
        ...options,
        views: skill?.views,
        sources: skill?.sources,
        skillTools: skill?.tools,
      }),
      options.disabledSources ?? [],
    ).tools,
    skill,
  );
