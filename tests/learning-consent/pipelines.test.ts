import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PRIVACY_COPY } from "@/features/privacy/privacy-copy";
import { LEARNING_SCOPES, type LearningScope } from "@/infrastructure/learning-consent";

/**
 * Every command that could learn from data asks the learning-consent gate
 * (#145, docs/privacy-design.md 2.4), as `tests/personal-reads` does for
 * routes. Each package script is listed here, either as a pipeline with the
 * file that calls `requireLearningConsent` and its scope, or with the reason
 * it reads no row a model could learn from. A new script, or a new entry file
 * under the training, evaluation, heart-brain or disclosure folders, fails until
 * it is listed. The per-pipeline refusals are tested next to each pipeline.
 */

type Gated = Readonly<{
  /** The file the package script runs. */
  entry: string;
  /** The file that calls the gate (the entry, or the runner it wires). */
  gate: string;
  scope: LearningScope;
}>;

const CONVERSATIONS: Gated = {
  entry: "scripts/training-data/build-conversations.ts",
  gate: "scripts/training-data/build-conversations.ts",
  scope: "training",
};
const ANSWER_KEY: Gated = {
  entry: "scripts/evaluation/build-answer-key.ts",
  gate: "scripts/evaluation/build-answer-key.ts",
  scope: "answer-key",
};

const GATED: Readonly<Record<string, Gated>> = {
  "training:conversations": CONVERSATIONS,
  "training:sample": CONVERSATIONS,
  "training:batches": {
    entry: "scripts/training-data/run-batches.ts",
    gate: "scripts/training-data/run-batches.ts",
    scope: "training",
  },
  "training:split": {
    entry: "scripts/training-data/split-conversations.ts",
    gate: "scripts/training-data/split-conversations.ts",
    scope: "training",
  },
  "eval:answer-key": ANSWER_KEY,
  "eval:answer-key:s7": ANSWER_KEY,
  "eval:answer-key:s7b": ANSWER_KEY,
  "eval:answer-key:s7h": ANSWER_KEY,
  "eval:answer-key:hb": ANSWER_KEY,
  "eval:answer-key:v1h": ANSWER_KEY,
  "eval:answer-key:v1f": ANSWER_KEY,
  "eval:answer-key:c3": ANSWER_KEY,
  "eval:answer-key:b2": ANSWER_KEY,
  "disclosure:prepare": {
    entry: "scripts/disclosure/prepare.ts",
    gate: "scripts/disclosure/prepare.ts",
    scope: "training",
  },
  "eval:answer-key:live": {
    entry: "evaluation/answer-key.test.ts",
    gate: "evaluation/answer-key.test.ts",
    scope: "answer-key",
  },
  eval: {
    entry: "scripts/evaluation/run-eval.ts",
    gate: "scripts/evaluation/eval-runner.ts",
    scope: "evaluation",
  },
  "eval:b2": {
    entry: "scripts/evaluation/run-eval.ts",
    gate: "scripts/evaluation/eval-runner.ts",
    scope: "evaluation",
  },
  "eval:b2:set": {
    entry: "scripts/evaluation/b2-set.ts",
    gate: "scripts/evaluation/b2-set.ts",
    scope: "evaluation",
  },
  "eval:report": {
    entry: "scripts/evaluation/run-report.ts",
    gate: "scripts/evaluation/run-report.ts",
    scope: "evaluation",
  },
  "eval:agreement": {
    entry: "scripts/evaluation/agreement-run.ts",
    gate: "scripts/evaluation/agreement-run.ts",
    scope: "evaluation",
  },
  "eval:compare": {
    entry: "scripts/evaluation/compare-run.ts",
    gate: "scripts/evaluation/compare-run.ts",
    scope: "evaluation",
  },
  "eval:spread-subjects": {
    entry: "scripts/evaluation/spread-subjects.ts",
    gate: "scripts/evaluation/spread-subjects.ts",
    scope: "evaluation",
  },
  "eval:cohort-codes": {
    entry: "scripts/evaluation/build-cohort-codes.ts",
    gate: "scripts/evaluation/build-cohort-codes.ts",
    scope: "evaluation",
  },
  "eval:heldout:s7h": {
    entry: "scripts/evaluation/heldout-s7h.ts",
    gate: "scripts/evaluation/heldout-s7h.ts",
    scope: "evaluation",
  },
  "eval:heldout:v1h": {
    entry: "scripts/evaluation/heldout-v1h.ts",
    gate: "scripts/evaluation/heldout-v1h.ts",
    scope: "evaluation",
  },
  "eval:rater-sheet": {
    entry: "scripts/evaluation/rater-sheet-run.ts",
    gate: "scripts/evaluation/rater-sheet-run.ts",
    scope: "evaluation",
  },
};

const APP = "the app or its dev server; personal reads are gated by tests/personal-reads";
const TOOLING = "repository tooling; reads code, docs or config, no data rows";
const SETUP = "setup or self-checks of this machine; counts and modes only";
const PUBLIC = "public reference documents (guidelines, literature, knowledge notes)";
const GENERATOR = "makes synthetic data from a seed; reads no person's rows";
const DB = "schema tooling; moves no rows into any learning set";
const LINK = "links a device or service; no learning";

const NOT_LEARNING: Readonly<Record<string, string>> = {
  "setup:local": SETUP,
  doctor: SETUP,
  "prompt:size": "measures the system prompt and tool list; no data rows",
  dev: APP,
  "dev:http": APP,
  "dev:https": APP,
  "dev:behind-https": APP,
  "https:gateway": APP,
  build: TOOLING,
  start: APP,
  typecheck: TOOLING,
  "typecheck:tests": TOOLING,
  lint: TOOLING,
  "lint:claims": TOOLING,
  "lint:links": TOOLING,
  "mcp:serve":
    "serves the query tools to an MCP client; they read the synthetic warehouse, refuse the imported and genome tools, and train nothing",
  format: TOOLING,
  "format:check": TOOLING,
  test: TOOLING,
  "test:isolation": TOOLING,
  "test:live-db":
    "runs the live database tests on a throwaway database with their own synthetic rows; no learning",
  "test:pinned":
    "runs the tests that check the pinned anatomy files; reads no person's data, no learning",
  postinstall: TOOLING,
  prepare: TOOLING,
  "db:generate": DB,
  "db:migrate": DB,
  "db:deploy": DB,
  "db:push": DB,
  "db:pull": DB,
  "db:upgrade": DB,
  "db:release-upgrade": DB,
  "db:verify": DB,
  "db:chat-backfill": DB,
  "db:chat-parity": DB,
  "db:chat-rollback": DB,
  "db:chat-switch-back": DB,
  "db:studio": "the person's own view of their database; no learning",
  "verify:import": TOOLING,
  sbom: TOOLING,
  "lab:local-only": SETUP,
  "lab:storage": SETUP,
  "vault:migrate": "seals the person's own rows in place (#141); no learning",
  "anchor:init": SETUP,
  "anchor:write":
    "signs the chains' heads (row, hash, time) into the anchors file (#300); no learning",
  "anchor:rotate": SETUP,
  "anchor:export": "prints the newest anchors and the public key (#300); no learning",
  "vault:rotate": "reseals the person's own rows under a new key (#141); no learning",
  "vault:ci-migrate":
    "runs vault:migrate twice on a throwaway database seeded with made-up fixtures; no learning",
  "skills:check": "runs skill evals over shipped synthetic fixtures; no person's rows",
  "new:tool": TOOLING,
  "new:tool:prove": TOOLING,
  "tools:snapshots": TOOLING,
  "sync:open-twin": TOOLING,
  "sync:verify": TOOLING,
  "flatten:open-twin": TOOLING,
  "oura:proxy": LINK,
  "whoop:proxy": LINK,
  "google-health:setup": LINK,
  "vitronic:connect": LINK,
  "vitronic:mint": LINK,
  "vitronic:cycle": "drives a test scan cycle against the scanner; no learning",
  "vitronic:reference-list":
    "writes the reference-scan list (identifiers only) to the ignored vitronic folder; no learning",
  "anatomy:fetch": PUBLIC,
  "anatomy:bake-rigged": "bakes shipped anatomy meshes; no data rows",
  "anatomy:export-still-bodies": "poses the synthetic demo bodies as still files",
  "anatomy:measure-still-bodies": "measures the synthetic demo bodies; writes nothing",
  "anatomy:bake-fitted-vessels":
    "bakes fitted reference vessels from the pinned atlases; no data rows",
  "blender:fit-atlas":
    "fits pinned atlases to synthetic demo bodies in Blender; no data rows",
  "blender:cleanup": "cleans the synthetic demo body in Blender; refuses BodyLoop paths",
  "blender:fit-skeleton":
    "fits the pinned s0859 ribcage to the HRA female spine in Blender; no data rows",
  "blender:self-check": "runs the Blender scripts on synthetic meshes; no data rows",
  "anatomy:quantise-fitted":
    "quantises the atlases fitted to synthetic demo bodies; no data rows",
  "fonts:install": TOOLING,
  "voice:setup":
    "downloads and builds the pinned whisper.cpp and its model after the person says yes; no data rows",
  "voice:serve":
    "serves speech to text on loopback, and text to speech only with a voice the person set up; keeps nothing it hears or says and trains nothing",
  "voice:time":
    "times the local speech sidecar on fixed sentences; writes only timings and what was heard of them",
  "synthea:generate": GENERATOR,
  "synthea:s7": GENERATOR,
  "synthea:pin": GENERATOR,
  "demo:load":
    "makes the synthetic demo cohort from fixed seeds and loads it into the warehouse; reads no person's rows",
  "rhythm-bench":
    "benchmarks the rhythm detector on simulated signals and the public PhysioNet AFDB, never the app's rows",
  "rhythm-bench:resolution":
    "aggregates simulated rhythm days and the public PhysioNet AF databases; never the app's rows",
  "rhythm-bench:rr-grid":
    "compares simulated rhythm windows with the public PhysioNet AF databases; never the app's rows",
  "wearables:generate": GENERATOR,
  "scans:generate":
    "writes synthetic scan bundles from a generated Synthea cohort's own height and weight; reads no person's rows or scans",
  "wearables:two-source":
    "writes synthetic two-source summaries and their planted labels to files from a seed (#508); no database, no person's rows",
  "attribution:w1":
    "writes the source-attribution study's synthetic items to files from a seed (P6, #508); no database, no person's rows",
  "attribution:partb":
    "analyses simulated participants, or a responses file it is given, for the user study and writes the result to a file (P6, #508); no database, no person's rows",
  "attribution:rater":
    "writes a blinded rater sheet of synthetic study answers and reads it back to agreement figures (P6, #508); no database, no person's rows",
  "attribution:study":
    "runs local models or fakes on the study's synthetic items and writes answers and scores to files (P6, #508); no database, no person's rows",
  "attribution:stimuli":
    "writes the user study's synthetic persona, trials and static preview pages to files from a seed (P6, #508); no database, no person's rows",
  "genome:synth": GENERATOR,
  "genome:ingest": "loads synthetic genotypes (genome-synth) into a training database",
  "genome:ingest:db": "loads synthetic genotypes (genome-synth) into a training database",
  "heart-brain":
    "a research analysis of the Synthea 1M archives read by batch number; it has no path to the app database",
  "heart-brain:timing": "reads the people files heart-brain wrote from Synthea archives",
  "heart-brain:wearables":
    "reads the people files heart-brain wrote and synthetic wearable series",
  "heart-brain:af-subset":
    "reads the Synthea 1M archives by batch number; synthetic only, no path to the app database",
  "heart-brain:event-rates":
    "reads the Synthea 1M archives by batch number; synthetic only, no path to the app database",
  "heart-brain:excess":
    "reads the people files heart-brain wrote from Synthea archives; synthetic only",
  "heart-brain:oracle":
    "reads the Synthea 1M archives by batch number; synthetic only, no path to the app database",
  "disclosure:analyze":
    "scores the files the GPU steps wrote from the sets disclosure:prepare made under the gate; reads no subject row",
  "eval:hb-verdicts":
    "tallies verdict phrases in eval runs, each gated when it ran; reads no subject row",
  "gbd:import":
    "imports IHME GBD population estimates from files a person downloaded (#387); reads no subject row",
  "warehouse:ingest":
    "loads synthetic cohorts into the warehouse; it refuses other labels",
  "knowledge:ingest": PUBLIC,
  "eval:guidelines": PUBLIC,
  "eval:router-fixture": "labels the committed question text; reads no subject",
  "literature:fetch": PUBLIC,
  "literature:ingest": PUBLIC,
  "knowledge:biomarkers": PUBLIC,
  "ark:build": "builds the Ark app; no data rows",
  "ark:test": "tests the Ark app on synthetic fixtures",
};

/** Entry files in the learning folders that are not a package script's pipeline. */
const OTHER_ENTRIES: Readonly<Record<string, string>> = {
  "scripts/evaluation/build-router-fixture.ts": NOT_LEARNING["eval:router-fixture"] ?? "",
  "scripts/evaluation/generate-v1f.ts":
    "writes the v1f questions from the committed synthetic subjects table; reads no database",
  "scripts/heart-brain/run.ts": NOT_LEARNING["heart-brain"] ?? "",
  "scripts/heart-brain/oracle-run.ts": NOT_LEARNING["heart-brain:oracle"] ?? "",
  "scripts/heart-brain/af-subset-run.ts": NOT_LEARNING["heart-brain:af-subset"] ?? "",
  "scripts/heart-brain/event-rates-reference-run.ts":
    NOT_LEARNING["heart-brain:event-rates"] ?? "",
  "scripts/heart-brain/excess-run.ts": NOT_LEARNING["heart-brain:excess"] ?? "",
  "scripts/disclosure/analyze.ts": NOT_LEARNING["disclosure:analyze"] ?? "",
  "scripts/evaluation/hb-verdicts-run.ts": NOT_LEARNING["eval:hb-verdicts"] ?? "",
  "scripts/heart-brain/timing-run.ts": NOT_LEARNING["heart-brain:timing"] ?? "",
  "scripts/heart-brain/wearable-recovery-run.ts":
    NOT_LEARNING["heart-brain:wearables"] ?? "",
};

const ROOT = join(import.meta.dir, "../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const scripts = (
  JSON.parse(read("package.json")) as { scripts: Readonly<Record<string, string>> }
).scripts;

describe("every pipeline asks the learning-consent gate (#145)", () => {
  test("every package script is listed once, as gated or with a reason", () => {
    const gated = Object.keys(GATED);
    const open = Object.keys(NOT_LEARNING);
    expect(gated.filter((name) => open.includes(name))).toEqual([]);
    expect([...gated, ...open].sort()).toEqual(Object.keys(scripts).sort());
    expect(Object.values(NOT_LEARNING).filter((reason) => reason.length === 0)).toEqual(
      [],
    );
  });

  test("each gated script runs the file listed for it", () => {
    for (const [name, rule] of Object.entries(GATED)) {
      expect([name, (scripts[name] ?? "").includes(rule.entry)]).toEqual([name, true]);
    }
  });

  test("each gate file calls the gate with its scope", () => {
    for (const rule of Object.values(GATED)) {
      const source = read(rule.gate);
      const call = new RegExp(`requireLearningConsent\\(\\s*"${rule.scope}"`);
      expect([
        rule.gate,
        LEARNING_SCOPES.includes(rule.scope),
        call.test(source),
      ]).toEqual([rule.gate, true, true]);
    }
  });

  test("no command brings the gate a person's own row, as the Privacy page says", () => {
    // Once one does, `PRIVACY_COPY.noPersonalRunYet` is untrue: take it off the page.
    // This sees only `kind: "personal"` written out under scripts/. A row built in
    // another folder, or from a variable, gets past it.
    const own = readdirSync(join(process.cwd(), "scripts"), { recursive: true })
      .map(String)
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) =>
        /kind:\s*["'`]personal["'`]/.test(
          readFileSync(join(process.cwd(), "scripts", file), "utf8"),
        ),
      );
    expect(own).toEqual([]);
    expect(PRIVACY_COPY.noPersonalRunYet).toContain(
      "none of these runs uses personal data",
    );
  });

  test("an entry that wires a runner passes it the real consent store", () => {
    for (const rule of Object.values(GATED)) {
      if (rule.entry === rule.gate) continue;
      expect([rule.entry, read(rule.entry).includes("databaseLearningGate()")]).toEqual([
        rule.entry,
        true,
      ]);
    }
  });

  test("every entry file in the learning folders is a gated pipeline or listed", () => {
    const isEntry = /\(import\.meta as \{ main\?: boolean \}\)\.main/;
    const commands = Object.values(scripts).join(" ");
    const found = [
      "scripts/training-data",
      "scripts/evaluation",
      "scripts/heart-brain",
      "scripts/disclosure",
    ]
      .flatMap((dir) =>
        readdirSync(join(ROOT, dir))
          .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
          .map((name) => `${dir}/${name}`),
      )
      .filter((file) => isEntry.test(read(file)) || commands.includes(file))
      .sort();
    const known = [
      ...new Set([
        ...Object.values(GATED).map((rule) => rule.entry),
        ...Object.keys(OTHER_ENTRIES),
      ]),
    ].filter((file) => file.startsWith("scripts/"));
    expect(found).toEqual(known.sort());
  });
});
