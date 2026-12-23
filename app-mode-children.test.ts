import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * The programs the server starts, and so who could read the Mac app's launch
 * key from their environment (docs/mac-app.md). Each is named here with why
 * it cannot: a new one fails this test until it is looked at.
 */
const ROOT = import.meta.dir;

const KNOWN: Readonly<Record<string, string>> = {
  // Java gets PATH, TZ and LANG only, and the Mac app's server has no generator.
  "features/synthea/synthea-runner.ts": "an environment of its own",
  // The Lab's `git rev-parse`; the Mac app's server has no Lab.
  "features/lab/run-lab-checks.ts": "website only",
  // demo:load on a synthetic server's first start; never in the Mac app, and PATH, HOME, DATABASE_URL and DATA_MODE only.
  "infrastructure/demo-first-start-runtime.ts": "never in app mode",
};

const STARTS_A_PROGRAM = /node:child_process|Bun\.spawn|\bnew Worker\(/;

const sourceFiles = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

describe("programs the server starts", () => {
  test("are only the known ones", () => {
    const found = ["app", "features", "infrastructure"]
      .flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .filter((path) => STARTS_A_PROGRAM.test(readFileSync(path, "utf8")))
      .map((path) => relative(ROOT, path).split(sep).join("/"))
      .sort();
    expect(found).toEqual(Object.keys(KNOWN).sort());
  });

  test("Synthea's Java is given its own environment, not the server's", () => {
    const source = readFileSync(join(ROOT, "features/synthea/synthea-runner.ts"), "utf8");
    expect(source).toMatch(/env: \{ PATH: env\.childPath, TZ: "UTC", LANG: "C\.UTF-8"/);
    expect(source).not.toContain("process.env");
  });
});
