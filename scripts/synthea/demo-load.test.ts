import { describe, expect, test } from "bun:test";

import { COHORT_PRESETS, EVALUATION_COHORT_IDS } from "./cohort-presets";
import { DEMO_COHORT_ARCHIVE } from "../../infrastructure/local-artefacts";
import { DEMO_CONTENT_SHA256 } from "./cohort-presets";
import {
  archiveBytesProblem,
  DEMO_PATIENT_FILES,
  demoSteps,
  LOAD_ENV,
  loadSteps,
  parseDemoArgs,
  settingsProblem,
  summaryLine,
  unpackedDemoProblem,
} from "./demo-load";

describe("demo:load", () => {
  test("loads only into a synthetic database it is given", () => {
    expect(
      settingsProblem({ DATABASE_URL: "postgresql://x/y", DATA_MODE: "synthetic" }),
    ).toBeNull();
    expect(
      settingsProblem({ DATABASE_URL: "postgresql://x/y", DATA_MODE: "personal" }),
    ).toBe("DATA_MODE must be synthetic");
    expect(settingsProblem({ DATA_MODE: "synthetic" })).toBe("DATABASE_URL is not set");
  });

  test("generates the demo preset, then its wearables and scans, then loads all three", () => {
    const steps = demoSteps();
    expect(steps.map((step) => step.label)).toEqual([
      "generate people",
      "generate wearables",
      "generate scans",
      "load people",
      "load wearables",
      "load scans",
    ]);
    expect(steps[0]!.command).toEqual([
      "bash",
      "scripts/synthea/generate-local.sh",
      "--preset",
      "demo",
    ]);
    for (const step of steps.slice(3)) {
      expect(step.command.slice(-2)).toEqual(["--cohort", COHORT_PRESETS.demo.cohortId]);
    }
    // No step migrates the database.
    expect(steps.some((step) => step.command.join(" ").includes("migrate"))).toBe(false);
  });

  test("is its own cohort, never the evaluation one", () => {
    expect(COHORT_PRESETS.demo.cohortId).toBe("synthea-v4-seed2412");
    expect(EVALUATION_COHORT_IDS).not.toContain(COHORT_PRESETS.demo.cohortId);
  });

  test("runs as a local server with no sign-in and no network model", () => {
    expect(LOAD_ENV).toEqual({
      LOCAL_MVP: "true",
      AUTH_DISABLED: "true",
      LOCAL_ONLY: "true",
      LLM_PROVIDER: "ollama",
    });
  });

  test("ends with one line of people and rows", () => {
    expect(
      summaryLine({
        people: 60,
        observations: 77624,
        conditions: 2468,
        medicationRequests: 3653,
      }),
    ).toBe(
      "demo:load synthea-v4-seed2412: 60 people, 77624 observations, 2468 conditions, 3653 medication requests",
    );
  });

  test("--from-archive loads the pinned archive, by default from .synthea/downloads", () => {
    expect(parseDemoArgs([], "/repo")).toEqual({ kind: "generate" });
    expect(parseDemoArgs(["--from-archive"], "/repo")).toEqual({
      kind: "archive",
      path: `/repo/.synthea/downloads/${DEMO_COHORT_ARCHIVE.archive}`,
    });
    expect(parseDemoArgs(["--from-archive", "x.tar.zst"], "/repo")).toEqual({
      kind: "archive",
      path: "/repo/x.tar.zst",
    });
    expect(parseDemoArgs(["--other"], "/repo")).toBeNull();
    expect(parseDemoArgs(["--from-archive", "a", "b"], "/repo")).toBeNull();
  });

  test("from an archive it only loads: nothing is generated", () => {
    expect(loadSteps().map((step) => step.label)).toEqual([
      "load people",
      "load wearables",
      "load scans",
    ]);
    expect(demoSteps().slice(3)).toEqual([...loadSteps()]);
  });

  test("refuses an archive that is not the pinned one", () => {
    const pinned = {
      bytes: DEMO_COHORT_ARCHIVE.archiveBytes,
      sha256: DEMO_COHORT_ARCHIVE.archiveSha256,
    };
    expect(archiveBytesProblem(pinned)).toBeNull();
    expect(archiveBytesProblem({ ...pinned, sha256: "0".repeat(64) })).toContain(
      "not the pinned",
    );
    expect(archiveBytesProblem({ ...pinned, bytes: 1 })).toContain("not the pinned");
  });

  test("refuses unpacked files that are not the demo people", () => {
    const right = {
      files: DEMO_PATIENT_FILES,
      contentSha256: DEMO_CONTENT_SHA256,
      manifestCohortId: "synthea-v4-seed2412",
    };
    expect(unpackedDemoProblem(right)).toBeNull();
    expect(unpackedDemoProblem({ ...right, files: 37 })).toContain("37 patient files");
    expect(unpackedDemoProblem({ ...right, contentSha256: "x" })).toContain(
      "contentSha256 x",
    );
    expect(
      unpackedDemoProblem({ ...right, manifestCohortId: "synthea-v4-seed42" }),
    ).toContain("synthea-v4-seed42");
  });
});
