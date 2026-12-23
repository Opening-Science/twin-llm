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
 *
 *   bun run demo:load -- --from-archive [path]
 *
 * loads the same people from the pinned release archive instead
 * (DEMO_COHORT_ARCHIVE; default path under .synthea/downloads): no Java and
 * no Synthea. The archive is checked against its pinned size and SHA-256, and
 * the unpacked patient files against DEMO_CONTENT_SHA256, before anything is
 * loaded. `setup:local` downloads the archive and runs this; so does a
 * synthetic server's first start when it finds no demo people.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { DEMO_COHORT_ARCHIVE } from "../../infrastructure/local-artefacts";
import { cohortContentSha256 } from "./cohort-checksum";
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

/** Patient files in the demo cohort: 50 living people and 10 who died. */
export const DEMO_PATIENT_FILES = 60;

/** The three loads into the warehouse, from the cohort's folder. */
export const loadSteps = (): readonly Step[] => {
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
    { label: "load people", command: ingest(join(OUT, "fhir")) },
    { label: "load wearables", command: ingest(join(OUT, "wearables")) },
    { label: "load scans", command: ingest(join(OUT, "scans")) },
  ];
};

/** The steps, in order; each must exit 0 before the next starts. */
export const demoSteps = (): readonly Step[] => {
  const fhir = join(OUT, "fhir");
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
    ...loadSteps(),
  ];
};

export type DemoSource =
  Readonly<{ kind: "generate" }> | Readonly<{ kind: "archive"; path: string }>;

/** What to load from, from the command line; null for anything else. */
export const parseDemoArgs = (
  argv: readonly string[],
  root: string = ROOT,
): DemoSource | null => {
  if (argv.length === 0) return { kind: "generate" };
  if (argv[0] !== "--from-archive" || argv.length > 2) return null;
  return {
    kind: "archive",
    path: argv[1]
      ? resolve(root, argv[1])
      : join(root, DEMO_COHORT_ARCHIVE.downloadDir, DEMO_COHORT_ARCHIVE.archive),
  };
};

/** Why the archive's bytes are not the pinned archive, or null when they are. */
export const archiveBytesProblem = (
  found: Readonly<{ bytes: number; sha256: string }>,
): string | null =>
  found.bytes !== DEMO_COHORT_ARCHIVE.archiveBytes ||
  found.sha256 !== DEMO_COHORT_ARCHIVE.archiveSha256
    ? `the archive is not the pinned ${DEMO_COHORT_ARCHIVE.archive} (${String(found.bytes)} bytes, SHA-256 ${found.sha256})`
    : null;

/** Why the unpacked archive is not the demo cohort, or null when it is. */
export const unpackedDemoProblem = (
  found: Readonly<{ files: number; contentSha256: string; manifestCohortId: unknown }>,
): string | null => {
  if (found.files !== DEMO_PATIENT_FILES)
    return `the archive holds ${String(found.files)} patient files, the pin has ${String(DEMO_PATIENT_FILES)}`;
  if (found.contentSha256 !== DEMO_CONTENT_SHA256)
    return `the archive's patient files have contentSha256 ${found.contentSha256}, the pin is ${DEMO_CONTENT_SHA256}`;
  if (found.manifestCohortId !== PRESET.cohortId)
    return `the archive's manifest names cohort ${String(found.manifestCohortId)}, not ${PRESET.cohortId}`;
  return null;
};

/** The parts of the cohort's folder an archive brings; other files there stay. */
const ARCHIVE_PARTS = ["fhir", "wearables", "scans", "manifest.json"] as const;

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

/**
 * Checks the archive at `path` and puts its files in the cohort's folder.
 * Nothing in the folder changes unless every check passes.
 */
const unpackArchive = async (path: string): Promise<void> => {
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch {
    return fail(
      `no archive at ${path}; bun run setup:local downloads it from release ${DEMO_COHORT_ARCHIVE.tag}`,
    );
  }
  const problem = archiveBytesProblem({
    bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  if (problem) fail(`${problem}; nothing was loaded`);
  const unpacked = join(ROOT, DEMO_COHORT_ARCHIVE.downloadDir, "demo-cohort-unpack");
  await rm(unpacked, { recursive: true, force: true });
  await mkdir(unpacked, { recursive: true });
  try {
    const untar = spawnSync(
      "sh",
      ["-c", 'zstd -dc "$1" | tar -xf - -C "$2"', "sh", path, unpacked],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    if (untar.status !== 0)
      fail(`unpacking failed: ${String(untar.stderr).trim().slice(-300)}`);
    const fhir = join(unpacked, "fhir");
    const manifest = JSON.parse(
      await readFile(join(unpacked, "manifest.json"), "utf8").catch(() => "{}"),
    ) as { cohortId?: unknown };
    const wrong = unpackedDemoProblem({
      files: (await readdir(fhir).catch(() => [])).filter((name) =>
        name.endsWith(".json"),
      ).length,
      contentSha256: await cohortContentSha256(fhir).catch(() => "unreadable"),
      manifestCohortId: manifest.cohortId,
    });
    if (wrong) fail(`${wrong}; nothing was loaded`);
    await mkdir(OUT, { recursive: true });
    for (const part of ARCHIVE_PARTS) {
      await rm(join(OUT, part), { recursive: true, force: true });
      await rename(join(unpacked, part), join(OUT, part));
    }
  } finally {
    await rm(unpacked, { recursive: true, force: true });
  }
};

if (isMain) {
  const source = parseDemoArgs(process.argv.slice(2));
  if (source === null) fail("usage: demo:load [-- --from-archive [path]]");
  const problem = settingsProblem(process.env);
  if (problem) fail(problem);
  if (source?.kind === "archive") await unpackArchive(source.path);
  // SYNTHEA_NO_DOWNLOAD: a missing JAR stops the run instead of fetching one.
  const env = { ...process.env, ...LOAD_ENV, SYNTHEA_NO_DOWNLOAD: "1" };
  const steps = source?.kind === "archive" ? loadSteps() : demoSteps();
  for (const step of steps) {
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
