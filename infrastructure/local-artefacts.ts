/**
 * Files this app runs on that are not in the repository, with the pins they
 * must match, and where the software bill of materials is written. The
 * Synthea generator, `setup:local` and the Lab page read these, so the pin is
 * written down once. No I/O here: paths are relative to the working
 * directory and the caller resolves them.
 */

/**
 * Synthea v4.0.0, from open-twin tools/synthea/version.lock @ 130e3f64.
 * `scripts/synthea/generate-local.sh` reads these through
 * `scripts/synthea/synthea-pin.sh`, which `bun run synthea:pin` writes from
 * here; `infrastructure/pinned-constants.test.ts` fails if the two differ.
 */
export const SYNTHEA_VERSION = "v4.0.0";
export const SYNTHEA_JAR_URL = `https://github.com/synthetichealth/synthea/releases/download/${SYNTHEA_VERSION}/synthea-with-dependencies.jar`;
export const SYNTHEA_JAR_SHA256 =
  "ed43c20ad40ba5c3bc724503a5af032715fe3c491620b766148e7c2361e6ecc1";
/** Where the JAR goes when `SYNTHEA_JAR` is not set. */
export const SYNTHEA_JAR_DEFAULT_PATH = ".synthea/cache/synthea-with-dependencies.jar";

/**
 * The evaluation cohort's release archive: the 37 bundles and the generator's
 * manifest, made on Linux x86_64 (`scripts/setup/cohort-pins.ts` explains why
 * the architecture matters). `setup:local` keeps the download in
 * `downloadDir` for re-runs.
 */
export const EVAL_COHORT_ARCHIVE = {
  tag: "eval-cohort-v1",
  archive: "eval-cohort-synthea-v4-seed42-20260101.tar.zst",
  url: "https://github.com/Opening-Science/twin-llm/releases/download/eval-cohort-v1/eval-cohort-synthea-v4-seed42-20260101.tar.zst",
  archiveBytes: 4_911_581,
  archiveSha256: "45d84cad9882f9fe7365f42b7bc64b6cedcc6665a412c88a8e56e612712c2b14",
  downloadDir: ".synthea/downloads",
} as const;

/**
 * The demo people (synthea-v4-seed2412, `demo:load`) as a release asset: the
 * 60 patient files in `fhir/`, their synthetic wearables and scans, and the
 * generator's `manifest.json`. Made on an arm64 Mac by `demo:load`, the same
 * files the Mac app bundles. `setup:local` and `demo:load --from-archive`
 * load it; it is never the evaluation cohort.
 */
export const DEMO_COHORT_ARCHIVE = {
  tag: "demo-cohort-v1",
  archive: "demo-cohort-synthea-v4-seed2412.tar.zst",
  url: "https://github.com/Opening-Science/twin-llm/releases/download/demo-cohort-v1/demo-cohort-synthea-v4-seed2412.tar.zst",
  archiveBytes: 6_675_893,
  archiveSha256: "4c921ceefa62fb3068758ddf09ce8164336c7299a054020bc7e9a7765902c428",
  downloadDir: ".synthea/downloads",
} as const;

/** `bun run sbom` writes the CycloneDX file here (gitignored). */
export const SBOM_PATH = ".sbom/twin-llm.cdx.json";

/** Where `bun run eval` writes its runs (gitignored); the Lab lists them. */
export const EVAL_RUNS_DIR = "evaluation/runs";

/**
 * Where the second-rater view keeps each rater's salt (gitignored, #355);
 * outside the runs folder so the Lab does not list it as a run.
 */
export const RATER_SETS_DIR = "evaluation/rater-sets";

/**
 * Where `bun run rhythm-bench -- --out <dir>/<run>` writes its runs
 * (gitignored); the Lab shows the newest `result.json` in it.
 */
export const RHYTHM_BENCH_DIR = ".rhythm-bench";
