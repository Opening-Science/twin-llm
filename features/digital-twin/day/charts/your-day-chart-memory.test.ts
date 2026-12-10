import { describe, expect, test } from "bun:test";

import {
  CHART_MEMORY_PREFIX,
  chartMemoryKey,
  createChartMemory,
  mergeChoice,
  parseSavedCharts,
  readSavedCharts,
  saveCharts,
  type ChartStorage,
} from "./your-day-chart-memory";
import { type YourDayChartId } from "./your-day-charts";

const KNOWN = new Set<YourDayChartId>([
  "heart_rate",
  "steps",
  "resting_heart_rate",
  "hrv_rmssd",
  "sleep",
  "blood_glucose",
  "glucose",
  "observations:synthetic-a",
]);

/**
 * An LDL lab chart's id, built the way `observationCharts` builds it: source,
 * LOINC code, unit and timing. Not in `KNOWN`, so it stands for a chart the
 * day on screen cannot draw.
 */
const LDL: YourDayChartId = `observations:${JSON.stringify([
  "synthetic-lab",
  ["http://loinc.org", "13457-7"],
  "mg/dL",
  "observation",
])}`;

const memoryStorage = (): ChartStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
};

const throwing: ChartStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("Your Day chart memory", () => {
  test("keys by a hash of the subject ref, never the ref itself", async () => {
    const key = (await chartMemoryKey("synthetic-a"))!;
    expect(key.startsWith(CHART_MEMORY_PREFIX)).toBe(true);
    expect(key).not.toContain("synthetic-a");
    expect(key.slice(CHART_MEMORY_PREFIX.length)).toMatch(/^[0-9a-f]{64}$/);
    expect(await chartMemoryKey("synthetic-a")).toBe(key);
    expect(await chartMemoryKey("synthetic-b")).not.toBe(key);
  });

  test("no key, so nothing stored, where the browser cannot hash", async () => {
    expect(
      await chartMemoryKey("synthetic-a", () => Promise.reject(new Error("insecure"))),
    ).toBeNull();
  });

  test("a saved choice reads back in order", async () => {
    const storage = memoryStorage();
    const key = (await chartMemoryKey("synthetic-a"))!;
    expect(saveCharts(storage, key, ["steps", "sleep", "heart_rate"])).toBe(true);
    expect(readSavedCharts(storage, key, KNOWN)).toEqual([
      "steps",
      "sleep",
      "heart_rate",
    ]);
  });

  test("two subjects on one browser keep their own choice", async () => {
    const storage = memoryStorage();
    const a = (await chartMemoryKey("synthetic-a"))!;
    const b = (await chartMemoryKey("synthetic-b"))!;
    saveCharts(storage, a, ["steps"]);
    saveCharts(storage, b, ["sleep"]);
    expect(readSavedCharts(storage, a, KNOWN)).toEqual(["steps"]);
    expect(readSavedCharts(storage, b, KNOWN)).toEqual(["sleep"]);
  });

  test("never keeps more than six, saving or reading", () => {
    const seven = [...KNOWN].slice(0, 7);
    const storage = memoryStorage();
    saveCharts(storage, "k", seven);
    expect(JSON.parse(storage.data.get("k")!)).toHaveLength(6);
    expect(parseSavedCharts(JSON.stringify(seven), KNOWN)).toEqual(seven.slice(0, 6));
  });

  test("drops unknown ids and repeats", () => {
    expect(
      parseSavedCharts(
        JSON.stringify(["steps", "retired_marker", "steps", 42, "sleep"]),
        KNOWN,
      ),
    ).toEqual(["steps", "sleep"]);
  });

  test("falls back when nothing usable is stored", () => {
    expect(parseSavedCharts(null, KNOWN)).toBeNull();
    expect(parseSavedCharts("not json", KNOWN)).toBeNull();
    expect(parseSavedCharts(JSON.stringify({ steps: true }), KNOWN)).toBeNull();
    expect(parseSavedCharts(JSON.stringify(["gone", "also_gone"]), KNOWN)).toBeNull();
  });

  test("a merged edit keeps unseen charts after the picked ones, six at most", () => {
    expect(mergeChoice([LDL, "steps"], ["sleep", "steps"], KNOWN)).toEqual([
      "sleep",
      "steps",
      LDL,
    ]);
    expect(mergeChoice([LDL], [...KNOWN].slice(0, 6), KNOWN)).toHaveLength(6);
  });

  test("an empty choice made on purpose stays empty", () => {
    expect(parseSavedCharts("[]", KNOWN)).toEqual([]);
  });

  test("blocked or missing storage is not an error", () => {
    expect(readSavedCharts(throwing, "k", KNOWN)).toBeNull();
    expect(saveCharts(throwing, "k", ["steps"])).toBe(false);
    expect(readSavedCharts(null, "k", KNOWN)).toBeNull();
    expect(saveCharts(null, "k", ["steps"])).toBe(false);
  });
});

describe("Your Day's chart memory for one subject", () => {
  /** A digest the test releases by hand, so the key arrives when we say. */
  const heldDigest = () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const digest = async (data: Uint8Array<ArrayBuffer>) => {
      await gate;
      return data.slice().buffer;
    };
    return { digest, release };
  };
  const instantDigest = async (data: Uint8Array<ArrayBuffer>) => data.slice().buffer;
  const keyFor = async (subject: string) =>
    (await chartMemoryKey(subject, instantDigest))!;
  const memoryFor = (
    storage: ChartStorage,
    restored: YourDayChartId[][],
    digest: (data: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer> = instantDigest,
  ) =>
    createChartMemory({
      subjectRef: "synthetic-a",
      known: KNOWN,
      storage: () => storage,
      onRestore: (ids) => restored.push(ids),
      digest,
    });

  test("restores the saved choice once the key arrives", async () => {
    const storage = memoryStorage();
    saveCharts(storage, await keyFor("synthetic-a"), ["sleep", "steps"]);
    const restored: YourDayChartId[][] = [];
    await memoryFor(storage, restored).ready;
    expect(restored).toEqual([["sleep", "steps"]]);
  });

  test("Apply and Remove save the new set", async () => {
    const storage = memoryStorage();
    const memory = memoryFor(storage, []);
    await memory.ready;
    const key = await keyFor("synthetic-a");
    memory.choose(["heart_rate", "steps", "sleep"]); // Apply
    expect(readSavedCharts(storage, key, KNOWN)).toEqual([
      "heart_rate",
      "steps",
      "sleep",
    ]);
    memory.choose(["heart_rate", "sleep"]); // Remove steps
    expect(readSavedCharts(storage, key, KNOWN)).toEqual(["heart_rate", "sleep"]);
  });

  test("a pick made before the key arrives wins and is saved, not loaded over", async () => {
    const storage = memoryStorage();
    const key = await keyFor("synthetic-a");
    saveCharts(storage, key, ["sleep"]);
    const { digest, release } = heldDigest();
    const restored: YourDayChartId[][] = [];
    const memory = memoryFor(storage, restored, digest);
    memory.choose(["glucose", "steps"]);
    release();
    await memory.ready;
    expect(restored).toEqual([]);
    expect(readSavedCharts(storage, key, KNOWN)).toEqual(["glucose", "steps"]);
  });

  test("a chart a day cannot draw stays saved when another is removed", async () => {
    const storage = memoryStorage();
    const key = await keyFor("synthetic-a");
    saveCharts(storage, key, [LDL, "glucose", "heart_rate"]);
    const restored: YourDayChartId[][] = [];
    // This day has no LDL reading, so LDL is not on offer.
    const memory = memoryFor(storage, restored);
    await memory.ready;
    expect(restored).toEqual([["glucose", "heart_rate"]]);
    memory.choose(["glucose"]); // Remove heart rate
    expect(JSON.parse(storage.data.get(key)!)).toEqual(["glucose", LDL]);
    const withLdl = new Set<YourDayChartId>([...KNOWN, LDL]);
    expect(readSavedCharts(storage, key, withLdl)).toEqual(["glucose", LDL]);
  });

  test("a pick made before the key arrives keeps the charts it could not see", async () => {
    const storage = memoryStorage();
    const key = await keyFor("synthetic-a");
    saveCharts(storage, key, [LDL, "sleep"]);
    const { digest, release } = heldDigest();
    const memory = memoryFor(storage, [], digest);
    memory.choose(["steps"]);
    release();
    await memory.ready;
    expect(JSON.parse(storage.data.get(key)!)).toEqual(["steps", LDL]);
  });

  test("after the page moves on, nothing restores or saves", async () => {
    const storage = memoryStorage();
    const key = await keyFor("synthetic-a");
    saveCharts(storage, key, ["sleep"]);
    const { digest, release } = heldDigest();
    const restored: YourDayChartId[][] = [];
    const memory = memoryFor(storage, restored, digest);
    memory.dispose();
    memory.choose(["steps"]);
    release();
    await memory.ready;
    expect(restored).toEqual([]);
    expect(readSavedCharts(storage, key, KNOWN)).toEqual(["sleep"]);
  });
});
