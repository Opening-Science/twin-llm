/**
 * Host CLI for the eval harness (C3a). The logic and its tests live in
 * `eval-runner.ts`; this file only wires the real ports.
 *
 *   bun run eval -- --models ollama:qwen3:4b --latency-set
 *   bun run eval -- --models ollama:qwen3:4b --items Q-S1-11,Q-S5-05 --run-id smoke
 *   bun run eval -- --models ollama:qwen3:4b --latency-set --replay
 *   bun run eval -- --models agent:rhythm --set s7
 *   bun run eval -- --models ollama:qwen3:8b --set s7h --decline-wording w2
 *   bun run eval -- --models ollama:qwen3:4b --arm context-oracle
 *   bun run eval -- --models ollama:qwen3:4b --arm context-fair
 *   bun run eval -- --models ollama:qwen3:4b --arm code
 *   bun run eval -- --models ollama:qwen3:4b --set v1h --repeats 3
 *
 * The package script passes `--env-file=.env.eval`, a copy of
 * `.env.synthetic.example` pointed at a throwaway database holding only
 * synthea-v4-seed42, so Bun never loads `.env.local`. `--models` must name the
 * provider in that file (one provider per run); on `exoscale` and `remote-gpu`
 * each id must be listed by a vLLM server's `/v1/models` when the run starts.
 *
 * Before any model runs and again before `meta.json`, the learning-consent gate
 * (#145) checks that the cohort's subjects are synthetic.
 *
 * Model calls are recorded under `evaluation/cache/`, runs under
 * `evaluation/runs/<run-id>/`; both are gitignored.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { access, appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { type EvalDeps, type ModelSpec, EvalSetupError, runEval } from "./eval-runner";
import { DEFAULT_OLLAMA_BASE_URL } from "../../infrastructure/ollama-context";
import { withLocalGbd } from "./gbd-local-route";
import { type CacheStore } from "./model-cache";

const RUNS_DIR = "evaluation/runs";

/**
 * The run folder's `pid` file: this process's id, for the activity feed's
 * Mac companion, which may pause a running evaluation (docs/activity.md). It
 * is removed as the process exits; one left by a crash is ignored once the
 * run is no longer running. Nothing in a run's results or meta.json uses it.
 */
const pidFiles: string[] = [];
const writeRunPid = async (dir: string): Promise<void> => {
  const path = join(dir, "pid");
  await writeFile(path, `${process.pid}\n`);
  pidFiles.push(path);
};

/**
 * The run folder's `total` file: how many result lines the run will append,
 * for the activity feed's progress (docs/activity.md). Removed with `pid` as
 * the process exits; nothing in a run's results or meta.json uses it.
 */
const writeRunTotal = async (dir: string, total: number): Promise<void> => {
  const path = join(dir, "total");
  await writeFile(path, `${total}\n`);
  pidFiles.push(path);
};
const CACHE_DIR = "evaluation/cache";

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false,
  );

/**
 * One file per key. A write goes to `<key>.json.<pid>.tmp` and is renamed into
 * place, so a run killed mid-write never leaves half an entry under the key.
 */
export const fileCacheStore = (dir: string, pid: number = process.pid): CacheStore => ({
  read: async (key) => {
    const path = join(dir, `${key}.json`);
    return (await exists(path)) ? readFile(path, "utf8") : null;
  },
  write: async (key, text) => {
    await mkdir(dir, { recursive: true });
    const target = join(dir, `${key}.json`);
    const temporary = `${target}.${pid}.tmp`;
    await writeFile(temporary, text);
    await rename(temporary, target);
  },
});

const hostOf = (url: string | null): string | null => (url ? new URL(url).host : null);

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const { serverEnv, infomaniakOpenAiBaseUrl } = await import("../../infrastructure/env");
  const { fetchChatCatalog, vllmBaseUrlFor } =
    await import("../../infrastructure/fetch-model-catalog");
  const { findRunnableSkill, runnableSkills } =
    await import("../../features/skills/load-skills");
  const { isoLocalDate } = await import("../../infrastructure/format-measure");
  const { createChatTools, createTurnTools } =
    await import("../../features/chat/chat-tools");
  const { resolveLanguageModel } =
    await import("../../features/chat/resolve-language-model");
  const { loadSessionAudit } =
    await import("../../features/chat/response/load-session-audit");
  const { databaseLearningGate, warehouseSubjectRows } =
    await import("../../infrastructure/learning-consent-store");
  const queryTools = await import("../../packages/query-tools/tools");
  const { runKeyedTool } = await import("./build-answer-key");
  const { database } = await import("../../infrastructure/database");
  const { findConditionsInDatabase, findMedicationRequestsInDatabase, toNumber } =
    await import("../../packages/query-tools/ports");
  const { readFairRecord } = await import("./fair-record-read");
  const { gbdLocalPortsIfImported } =
    await import("../../features/chat/gbd-local-tool-deps");
  const { gbdProbeRows } = await import("../../packages/gbd-local/store");
  const { createHostSandbox } = await import("./code-sandbox-host");
  /** Every dated record of a subject (#320); the cap only guards a runaway read. */
  const WHOLE_RECORD = {
    start: new Date("1900-01-01T00:00:00Z"),
    end: new Date("2100-01-01T00:00:00Z"),
    take: 100_000,
  } as const;

  const env = serverEnv();

  // Not in the disclosure ledger (#140): the harness reads synthetic cohorts
  // only (the #145 gate refuses any other row) and runs against its own
  // database, not the person's.
  const EVAL_NOT_RECORDED =
    "evaluation harness: synthetic cohorts only, its own database";

  const endpointHost = (spec: ModelSpec): string | null => {
    switch (spec.provider) {
      case "ollama":
        return hostOf(env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL);
      case "exoscale":
      case "remote-gpu":
        return hostOf(vllmBaseUrlFor(spec.provider, spec.modelId));
      case "infomaniak":
        return hostOf(infomaniakOpenAiBaseUrl(env));
      case "openrouter":
        return "openrouter.ai";
      default:
        return null;
    }
  };

  // S4 runs on the local GBD store when the eval database holds imported results (#387).
  const gbdLocal = await gbdLocalPortsIfImported();

  const deps: EvalDeps = {
    dataMode: env.DATA_MODE,
    llmProvider: env.LLM_PROVIDER,
    hasEnv: withLocalGbd(
      (name) => Boolean(Reflect.get(env, name)),
      gbdLocal !== undefined,
    ),
    gbdLocalProbeRows: gbdLocal === undefined ? null : () => gbdProbeRows(database()),
    readText: (path) => readFile(path, "utf8"),
    // Read at run time: vLLM providers route each id to the server that lists it.
    // The same catalog the chat route checks, agents included.
    listModels: async () => (await fetchChatCatalog(runnableSkills())) ?? [],
    findSkill: findRunnableSkill,
    resolveModel: async (spec) => {
      const model = resolveLanguageModel(spec.modelId, {
        hasWearableNarrative: false,
        disclosure: { notRecorded: EVAL_NOT_RECORDED },
      });
      if (typeof model === "string") {
        throw new EvalSetupError("MODEL_NOT_LISTED", `${spec.modelId} did not resolve`);
      }
      return { model, mock: false, host: endpointHost(spec) };
    },
    timeoutSignal: (timeoutMs) => AbortSignal.timeout(timeoutMs),
    // A plain model keeps the tool list and prompt it always had, so its cache
    // entries still match; an agent gets the chat route's turn tools.
    createTools: (scope, agent) =>
      agent === null
        ? { tools: createChatTools(scope, { gbdLocal }) }
        : createTurnTools(scope, { agent: agent.agent.id, gbdLocal }, agent.skill),
    loadAudit: loadSessionAudit,
    // Context arm (#302): the key's call through the real tool, on the database.
    runContextCall: (scope, tool, args) => runKeyedTool(queryTools, scope, tool, args),
    // Fair context arm (#320): the scope checked by the audited tools, then the
    // subject's whole record; synthetic subjects only, as the tools allow.
    readSubjectRecord: (scope, pick) =>
      readFairRecord(
        {
          listSubjects: (cohortId) =>
            queryTools.runListSubjects(scope, { cohort_id: cohortId }),
          subjectWindow: (subjectRef) =>
            queryTools.runSubjectWindow(scope, { subject_ref: subjectRef }),
          observations: async (subjectRef) =>
            (
              await database().observation.findMany({
                where: { subjectRef },
                select: {
                  loinc: true,
                  display: true,
                  value: true,
                  unitUcum: true,
                  effectiveAt: true,
                },
                orderBy: [{ effectiveAt: "asc" }, { loinc: "asc" }, { id: "asc" }],
              })
            ).map((row) => ({
              loinc: row.loinc,
              display: row.display,
              unit: row.unitUcum,
              value: toNumber(row.value),
              at: row.effectiveAt.toISOString(),
            })),
          conditions: async (subjectRef) =>
            (
              await findConditionsInDatabase({
                subjectRef,
                ...WHOLE_RECORD,
              })
            ).map((row) => ({
              code: row.code,
              display: row.display,
              onset: row.onsetAt?.toISOString() ?? null,
              abatement: row.abatementAt?.toISOString() ?? null,
              status: row.clinicalStatus,
            })),
          medications: async (subjectRef) =>
            (
              await findMedicationRequestsInDatabase({
                subjectRef,
                ...WHOLE_RECORD,
              })
            ).map((row) => ({
              code: row.code,
              display: row.display,
              authored: row.authoredAt?.toISOString() ?? null,
              status: row.status,
              dosage: row.dosageText.length === 0 ? null : row.dosageText.join("; "),
            })),
        },
        pick,
      ),
    // Code arm (#303): built and probed only when the run asks for it.
    createSandbox: () => createHostSandbox(),
    probeHost: { home: homedir(), repo: process.cwd() },
    cache: fileCacheStore(CACHE_DIR),
    prepareRun: async (runId) => {
      const dir = join(RUNS_DIR, runId);
      if (await exists(dir)) return false;
      await mkdir(dir, { recursive: true });
      await writeRunPid(dir);
      return true;
    },
    appendResult: (runId, line) =>
      appendFile(join(RUNS_DIR, runId, "results.jsonl"), line),
    announceTotal: (runId, total) => writeRunTotal(join(RUNS_DIR, runId), total),
    writeMeta: (runId, json) => writeFile(join(RUNS_DIR, runId, "meta.json"), json),
    now: () => performance.now(),
    today: isoLocalDate,
    newRunId: () => `${isoLocalDate()}-${env.LLM_PROVIDER}-${Date.now().toString(36)}`,
    gitSha: () => execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    openTwinSha: () =>
      execFileSync("git", ["-C", ".open-twin", "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
    platform: `${process.platform}-${process.arch}`,
    logError: (message, detail) => {
      console.error(message, detail);
    },
    subjectRows: (cohortId) => warehouseSubjectRows([cohortId]),
    learning: databaseLearningGate(),
  };

  process.on("exit", () => {
    for (const path of pidFiles) rmSync(path, { force: true });
  });
  // Ctrl-C and a kill end through process.exit, so the pid file goes with them.
  process.once("SIGINT", () => process.exit(130));
  process.once("SIGTERM", () => process.exit(143));
  const code = await runEval(process.argv.slice(2), process, deps);
  process.exit(code);
}
