import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { checkStandalone, isStray, listFolder, strayMessage } from "./check-standalone";

/** Empty stand-in files only; no person's data. */
const made: string[] = [];
afterAll(() => {
  for (const root of made) rmSync(root, { recursive: true, force: true });
});

const GOOD = [
  "server.js",
  "package.json",
  ".next/server/app/page.js",
  "node_modules/dotenv/.env.example",
  "node_modules/next/package.json",
  "docs/mac-app.md",
  "skills/sleep/SKILL.md",
  "evaluation/questions.v1.json",
  "packages/anatomy/manifest.ts",
  "public/recap/objects/heart.glb",
];

const build = (files: readonly string[]): string => {
  const root = mkdtempSync(join(tmpdir(), "standalone-check-"));
  made.push(root);
  for (const file of files) {
    const path = join(root, ".next/standalone", file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "");
  }
  return root;
};

const check = (files: readonly string[], env = { TWINLLM_STANDALONE: "1" }) =>
  checkStandalone({ env, root: build(files), exists: existsSync, list: listFolder });

describe("what a standalone build may hold", () => {
  test("only the folders the server uses", () => {
    expect(check(GOOD)).toBeNull();
  });

  test("fails on each kind of stray, and names it", () => {
    for (const [file, shown] of [
      [".synthea/synthea-v4-seed2412/fhir/a.json", ".synthea"],
      ["data/real/list.json", "data"],
      ["data/scans/one/scan.json", "data"],
      [".env.local", ".env.local"],
      ["docs/.env", "docs/.env"],
      ["evaluation/runs/r1/results.jsonl", "evaluation/runs"],
      ["evaluation/cache/c.json", "evaluation/cache"],
      ["evaluation/rater-sheets/key.json", "evaluation/rater-sheets"],
      ["evaluation/rater-sets/a.json", "evaluation/rater-sets"],
      ["packages/anatomy/stance.test.ts", "packages/anatomy/stance.test.ts"],
      ["features/a/scan.GLB", "features/a/scan.GLB"],
      ["features/a/scan.glb.enc", "features/a/scan.glb.enc"],
      ["features/a/scan.usdz", "features/a/scan.usdz"],
      ["docs/server.key", "docs/server.key"],
      ["node_modules/sharp/package.json", "node_modules/sharp"],
      ["node_modules/@img/colour/package.json", "node_modules/@img"],
      ["tests/fixtures/a.csv", "tests"],
      ["python/pyproject.toml", "python"],
      ["next.config.ts", "next.config.ts"],
    ] as const) {
      const problem = check([...GOOD, file]);
      expect(problem).toContain(`\n  ${shown}\n`);
      expect(problem).toContain("Do not ship it");
    }
  });

  test("names a folder once and never lists the files in it", () => {
    const problem = check([...GOOD, ".synthea/fhir/Someone_1.json"]);
    expect(problem).not.toContain("Someone");
  });

  test("a link is a stray, wherever it points", () => {
    const root = build(GOOD);
    symlinkSync(tmpdir(), join(root, ".next/standalone/docs/elsewhere"));
    const env = { TWINLLM_STANDALONE: "1" };
    expect(
      checkStandalone({ env, root, exists: existsSync, list: listFolder }),
    ).toContain("docs/elsewhere");
  });

  test("a build with no server is a failure, not a pass", () => {
    expect(check(["docs/a.md"])).toContain("no .next/standalone/server.js");
  });

  test("does nothing for the website's own build", () => {
    const deps = { root: "/nowhere", exists: existsSync, list: listFolder };
    for (const env of [{}, { TWINLLM_STANDALONE: "0" }]) {
      expect(checkStandalone({ ...deps, env })).toBeNull();
    }
  });
});

test("a name that only starts like an env file is no stray", () => {
  expect(isStray("docs/.environment.md")).toBe(false);
  expect(isStray("docs/.env.local")).toBe(true);
});

test("a long list is cut, and says how much is left", () => {
  const many = Array.from({ length: 25 }, (_, index) => `stray-${String(index)}`);
  expect(strayMessage(many)).toContain("and 5 more");
});

test("`bun run build` runs the check before the manifest is written", async () => {
  const { scripts } = (await Bun.file("package.json").json()) as {
    scripts: Record<string, string>;
  };
  expect(scripts.build).toMatch(
    /next build && bun scripts\/build\/check-standalone\.ts && /,
  );
});
