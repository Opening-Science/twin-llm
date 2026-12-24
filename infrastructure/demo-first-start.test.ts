import { describe, expect, test } from "bun:test";

import {
  DEMO_ARCHIVE_PATH,
  DEMO_LOAD_ARGS,
  type FirstStartFacts,
  firstStartDecision,
  loadDemoIfMissing,
} from "./demo-first-start";

const empty: FirstStartFacts = {
  dataMode: "synthetic",
  appMode: false,
  demoPeople: 0,
  archiveOnDisk: true,
};

const run = async (facts: FirstStartFacts, code = 0) => {
  const lines: string[] = [];
  let loads = 0;
  await loadDemoIfMissing({
    facts: async () => facts,
    runLoad: async () => {
      loads += 1;
      return code;
    },
    log: (line) => lines.push(line),
  });
  return { lines, loads };
};

describe("demo people on first start", () => {
  test("a synthetic server with none, and the archive on disk, loads them", async () => {
    expect(firstStartDecision(empty)).toEqual({ load: true });
    expect(await run(empty)).toEqual({
      loads: 1,
      lines: [
        "[demo] no demo people yet; loading them from the checked archive",
        "[demo] demo people loaded",
      ],
    });
  });

  test("never in personal mode, in the Mac app, or with demo people there", async () => {
    for (const facts of [
      { ...empty, dataMode: "personal" as const },
      { ...empty, appMode: true },
      { ...empty, demoPeople: 3 },
      { ...empty, demoPeople: null },
    ]) {
      expect(firstStartDecision(facts).load).toBe(false);
      expect((await run(facts)).loads).toBe(0);
    }
  });

  test("without the archive nothing is fetched; the log says how to load them", async () => {
    const result = await run({ ...empty, archiveOnDisk: false });
    expect(result.loads).toBe(0);
    expect(result.lines).toEqual([
      "[demo] no demo people and no demo-cohort-synthea-v4-seed2412.tar.zst; run bun run setup:local to load them",
    ]);
  });

  test("a failed load is logged, never thrown", async () => {
    expect((await run(empty, 1)).lines.at(-1)).toContain("failed (exit 1)");
    const lines: string[] = [];
    await loadDemoIfMissing({
      facts: async () => {
        throw new Error("database down");
      },
      runLoad: async () => 0,
      log: (line) => lines.push(line),
    });
    expect(lines).toEqual(["[demo] first-start check failed (Error)"]);
  });

  test("loads only the demo archive, through demo:load", () => {
    expect(DEMO_ARCHIVE_PATH).toBe(
      ".synthea/downloads/demo-cohort-synthea-v4-seed2412.tar.zst",
    );
    expect(DEMO_LOAD_ARGS).toEqual(["run", "demo:load", "--", "--from-archive"]);
  });
});
