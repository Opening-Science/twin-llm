import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { NOT_IN_CI, PINNED_FETCH_ARGS, PINNED_TESTS } from "./pinned-tests";

const ROOT = join(import.meta.dir, "../..");

describe("the pinned-file test list", () => {
  test("every listed file exists and skips on a missing file or tool", () => {
    for (const file of [
      ...PINNED_TESTS.map((entry) => entry.file),
      ...Object.keys(NOT_IN_CI),
    ]) {
      expect(existsSync(join(ROOT, file))).toBe(true);
      expect(readFileSync(join(ROOT, file), "utf8")).toContain("skipIf(");
    }
  });

  test("no file is both run and excused", () => {
    const run = new Set(PINNED_TESTS.map((entry) => entry.file));
    expect(Object.keys(NOT_IN_CI).filter((file) => run.has(file))).toEqual([]);
  });

  test("CI runs test:pinned after fetching exactly these files", () => {
    const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toContain(`bun run anatomy:fetch ${PINNED_FETCH_ARGS.join(" ")}`);
    expect(ci).toContain("bun run test:pinned");
  });
});
