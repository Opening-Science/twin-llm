import { expect, test } from "bun:test";

import { nextConfigFor, STANDALONE_NEVER } from "./next.config";

test("standalone output only with TWINLLM_STANDALONE=1", () => {
  expect(nextConfigFor({ TWINLLM_STANDALONE: "1" }).output).toBe("standalone");
  for (const value of [undefined, "", "0", "true", "yes", " 1"]) {
    expect(nextConfigFor({ TWINLLM_STANDALONE: value }).output).toBeUndefined();
  }
});

test("without the setting the config is the website's, unchanged", () => {
  expect(nextConfigFor({})).toBe(nextConfigFor({ TWINLLM_STANDALONE: "0" }));
  expect(nextConfigFor({}).outputFileTracingExcludes).toBeUndefined();
});

test("what a person types is not printed to the server's log", () => {
  for (const env of [{}, { TWINLLM_STANDALONE: "1" }]) {
    expect(nextConfigFor(env).logging).toEqual({ serverFunctions: false });
  }
});

test("a standalone build never carries personal data, runs or local settings", () => {
  const excludes = nextConfigFor({ TWINLLM_STANDALONE: "1" }).outputFileTracingExcludes;
  expect(excludes?.["/*"]).toEqual([...STANDALONE_NEVER]);
  expect(excludes?.["next-server"]).toEqual([...STANDALONE_NEVER]);
  expect(STANDALONE_NEVER).toContain("data/**");
  expect(STANDALONE_NEVER).toContain(".synthea/**");
  expect(STANDALONE_NEVER).toContain("evaluation/runs/**");
  expect(STANDALONE_NEVER).toContain(".env*");
  expect(STANDALONE_NEVER).toContain("tests/**");
  expect(STANDALONE_NEVER).toContain("node_modules/sharp/**");
  expect(STANDALONE_NEVER).toContain("node_modules/@img/**");
});

test("a standalone build writes no cache into its read-only bundle", () => {
  const app = nextConfigFor({ TWINLLM_STANDALONE: "1" });
  expect(app.images?.unoptimized).toBe(true);
  expect(app.experimental?.isrFlushToDisk).toBe(false);
  expect(app.experimental?.proxyClientMaxBodySize).toBe("52mb");
  const website = nextConfigFor({});
  expect(website.images?.unoptimized).not.toBe(true);
  expect(website.experimental?.isrFlushToDisk).not.toBe(false);
});
