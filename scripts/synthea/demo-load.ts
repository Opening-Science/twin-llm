/**
 * Host CLI: load the demo cohort, so the Mac app opens with synthetic people
 * to explore (plans/ecosystem.md, "It works the moment it opens").
 *
 *   DATABASE_URL=… DATA_MODE=synthetic JAVA_HOME=… SYNTHEA_JAR=… bun run demo:load
 *
 * It makes `--preset demo` with Synthea (50 people aged 30 to 80, fixed seeds
 * and dates), refuses a cohort whose checksum is not DEMO_CONTENT_SHA256,
 * makes their synthetic wearables and BodyLoop scans, and loads all three into
 * the database DATABASE_URL names. It applies no migrations, downloads nothing
 * (the JAR must be there: SYNTHEA_JAR or .synthea/cache) and reads no personal
 * data. Re-running is safe: bundles already loaded are skipped. Exits non-zero
 * on any failure and ends with one line: people and rows.
 */
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { COHORT_PRESETS, DEMO_CONTENT_SHA256 } from "./cohort-presets";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PRESET = COHORT_PRESETS.demo;
const OUT = join(ROOT, PRESET.out);
const PRELOAD = "./features/chat/response/preload-server-only.mjs";

/**
 * Settings the loading steps need beyond the caller's: a local-only server
 * with no sign-in, so the app's settings check passes with only DATABASE_URL
 * and DATA_MODE given. None of them reaches a network.
 */
export const LOAD_ENV = {
  LOCAL_MVP: "true",
  AUTH_DISABLED: "true",
  LOCAL_ONLY: "true",
  LLM_PROVIDER: "ollama",
} as const;

export type Step = Readonly<{ label: string; command: readonly string[] }>;

/** The steps, in order; each must exit 0 before the next starts. */
export const demoSteps = (): readonly Step[] => {
  const fhir = join(OUT, "fhir");
  const ingest = (dir: string): readonly string[] => [
    "bun",
    "--preload",
    PRELOAD,
    "scripts/warehouse/ingest.ts",
    dir,
    "--cohort",
    PRESET.cohortId,
  ];
  return [
    {
      label: "generate people",
      command: ["bash", "scripts/synthea/generate-local.sh", "--preset", "demo"],
    },
    {
      label: "generate wearables",
      command: ["bun", "scripts/synthetic-wearables/generate.ts", "--in", fhir],
    },
    {
      label: "generate scans",
      command: ["bun", "scripts/synthetic-scans/generate.ts", "--in", fhir],
    },
    { label: "load people", command: ingest(fhir) },
    { label: "load wearables", command: ingest(join(OUT, "wearables")) },
    { label: "load scans", command: ingest(join(OUT, "scans")) },
  ];
};

/** Why the caller's settings cannot load the demo, or null when they can. */
export const settingsProblem = (
  env: Readonly<Record<string, string | undefined>>,
): string | null => {
  if (env.DATA_MODE !== "synthetic") return "DATA_MODE must be synthetic";
  if (!env.DATABASE_URL) return "DATABASE_URL is not set";
  return null;
};

/** The one closing line the packaging script checks. */
export const summaryLine = (
  counts: Readonly<{
    people: number;
    observations: number;
    conditions: number;
    medicationRequests: number;
  }>,
): string =>
  `demo:load ${PRESET.cohortId}: ${String(counts.people)} people, ${String(counts.observations)} observations, ${String(counts.conditions)} conditions, ${String(counts.medicationRequests)} medication requests`;

const fail = (message: string): never => {
  process.stderr.write(`demo:load: ${message}\n`);
  process.exit(1);
};

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const problem = settingsProblem(process.env);
  if (problem) fail(problem);
  // SYNTHEA_NO_DOWNLOAD: a missing JAR stops the run instead of fetching one.
  const env = { ...process.env, ...LOAD_ENV, SYNTHEA_NO_DOWNLOAD: "1" };
  for (const step of demoSteps()) {
    const [program, ...args] = step.command;
    const run = spawnSync(program!, args, {
      cwd: ROOT,
      env,
      stdio: ["ignore", "ignore", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
    if (run.status !== 0) {
      fail(
        `${step.label} failed (exit ${String(run.status)}): ${String(run.stderr).trim().slice(-600)}`,
      );
    }
    if (step.label === "generate people") {
      const manifest = JSON.parse(await readFile(join(OUT, "manifest.json"), "utf8")) as {
        contentSha256?: string;
      };
      if (manifest.contentSha256 !== DEMO_CONTENT_SHA256) {
        fail(
          `the generated cohort's checksum ${String(manifest.contentSha256)} is not the pinned ${DEMO_CONTENT_SHA256}; nothing was loaded`,
        );
      }
    }
  }
  Object.assign(process.env, LOAD_ENV);
  const { database } = await import("../../infrastructure/database");
  const db = database();
  const where = { subject: { cohortId: PRESET.cohortId } };
  const [people, observations, conditions, medicationRequests] = await Promise.all([
    db.subject.count({ where: { cohortId: PRESET.cohortId } }),
    db.observation.count({ where }),
    db.condition.count({ where }),
    db.medicationRequest.count({ where }),
  ]);
  await db.$disconnect();
  if (people === 0) fail("no people were loaded");
  process.stdout.write(
    `${summaryLine({ people, observations, conditions, medicationRequests })}\n`,
  );
}
