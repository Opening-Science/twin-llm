import { describe, expect, test } from "bun:test";

import {
  chartMemoryKey,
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
  test("keeps one key per subject", () => {
    expect(chartMemoryKey("synthetic-a")).not.toBe(chartMemoryKey("synthetic-b"));
  });

  test("a saved choice reads back in order", () => {
    const storage = memoryStorage();
    const key = chartMemoryKey("synthetic-a");
    expect(saveCharts(storage, key, ["steps", "sleep", "heart_rate"])).toBe(true);
    expect(readSavedCharts(storage, key, KNOWN)).toEqual([
      "steps",
      "sleep",
      "heart_rate",
    ]);
  });

  test("two subjects on one browser keep their own choice", () => {
    const storage = memoryStorage();
    saveCharts(storage, chartMemoryKey("synthetic-a"), ["steps"]);
    saveCharts(storage, chartMemoryKey("synthetic-b"), ["sleep"]);
    expect(readSavedCharts(storage, chartMemoryKey("synthetic-a"), KNOWN)).toEqual([
      "steps",
    ]);
    expect(readSavedCharts(storage, chartMemoryKey("synthetic-b"), KNOWN)).toEqual([
      "sleep",
    ]);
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
