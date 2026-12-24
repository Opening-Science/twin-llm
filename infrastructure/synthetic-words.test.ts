import { describe, expect, test } from "bun:test";

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * On screen, data nobody recorded is called "synthetic data", never
 * "made-up". Comments, tests and the files below are left as they are.
 */
const KEPT: Readonly<Record<string, string>> = {
  // "a made-up address, DOI or figure": invented by the model, a rating rule.
  "features/lab/rater-rubric.ts": "rating rule",
  // Test-only fake scan, imported by tests alone.
  "features/scan-viewer/phantom.ts": "test fixture",
};

const ROOT = join(import.meta.dir, "..");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test(-helpers)?\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });

const isComment = (line: string): boolean => /^\s*(\/\/|\*|\/\*)/.test(line);

describe("synthetic data is called synthetic data", () => {
  test("no visible text in the app or features says made-up", () => {
    const found = ["app", "features"]
      .flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .filter((file) => !(relative(ROOT, file) in KEPT))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            !isComment(line) && /made[- ]up/i.test(line)
              ? [`${relative(ROOT, file)}:${String(index + 1)}`]
              : [],
          ),
      );
    expect(found).toEqual([]);
  });
});
