import { describe, expect, test } from "bun:test";

import {
  forgetPersonalMemory,
  YOUR_DAY_PANELS_PREFIX,
} from "@/infrastructure/personal-browser-memory";

import { chartMemoryKey, type ChartStorage } from "./your-day-chart-memory";
import { type YourDayChartId } from "./your-day-charts";
import {
  PANEL_LIMIT,
  panelChartsOnOffer,
  panelMemoryKey,
  panelProblem,
  parsePanels,
  readPanels,
  savePanels,
  type SavedPanel,
  withoutPanel,
  withPanel,
} from "./your-day-panels";

const SUPPORTED = new Set<YourDayChartId>([
  "heart_rate",
  "steps",
  "resting_heart_rate",
  "hrv_rmssd",
  "sleep",
  "glucose",
  "blood_glucose",
]);

const memoryStorage = () => {
  const data = new Map<string, string>();
  const storage: ChartStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
  return storage;
};

describe("which sets can be saved", () => {
  test("a name and one to six distinct supported charts", () => {
    expect(panelProblem("Morning", ["heart_rate"], SUPPORTED)).toBeNull();
    expect(
      panelProblem(
        "Six",
        ["heart_rate", "steps", "resting_heart_rate", "hrv_rmssd", "sleep", "glucose"],
        SUPPORTED,
      ),
    ).toBeNull();
    // Repeats count once.
    expect(panelProblem("Twice", ["steps", "steps"], SUPPORTED)).toBeNull();
  });

  test("no name, no charts, seven charts or a chart not on offer cannot be saved", () => {
    expect(panelProblem("   ", ["steps"], SUPPORTED)).toBe("name");
    expect(panelProblem("x".repeat(41), ["steps"], SUPPORTED)).toBe("name");
    expect(panelProblem("Empty", [], SUPPORTED)).toBe("empty");
    // A chart problem is named before a missing name, so the picker can say it.
    expect(panelProblem("", [], SUPPORTED)).toBe("empty");
    expect(panelProblem("Seven", [...SUPPORTED], SUPPORTED)).toBe("tooMany");
    expect(panelProblem("Odd", ["steps", "observations:x"], SUPPORTED)).toBe(
      "unsupported",
    );
  });
});

describe("the saved list", () => {
  const morning: SavedPanel = { name: "Morning", charts: ["heart_rate", "steps"] };
  const night: SavedPanel = { name: "Night", charts: ["sleep", "hrv_rmssd"] };

  test("a new panel goes first; one of the same name, case aside, is replaced", () => {
    const list = withPanel([morning], night);
    expect(list.map(({ name }) => name)).toEqual(["Night", "Morning"]);
    const replaced = withPanel(list, { name: "  morning ", charts: ["glucose"] });
    expect(replaced).toEqual([{ name: "morning", charts: ["glucose"] }, night]);
  });

  test("past the limit the oldest go; delete removes by name", () => {
    let list: SavedPanel[] = [];
    for (let index = 0; index <= PANEL_LIMIT; index++)
      list = withPanel(list, { name: `P${index}`, charts: ["steps"] });
    expect(list).toHaveLength(PANEL_LIMIT);
    expect(list.some(({ name }) => name === "P0")).toBe(false);
    expect(withoutPanel([morning, night], "MORNING")).toEqual([night]);
  });

  test("reading back keeps well-formed panels only, ids it cannot draw today too", () => {
    const raw = JSON.stringify([
      { name: "Labs", charts: ["observations:ldl", "steps", 3] },
      { name: "", charts: ["steps"] },
      { name: "Empty", charts: [] },
      { name: "Seven", charts: ["a", "b", "c", "d", "e", "f", "g"] },
      { name: "labs", charts: ["sleep"] },
      "junk",
    ]);
    expect(parsePanels(raw)).toEqual([
      { name: "Labs", charts: ["observations:ldl", "steps"] },
    ]);
    expect(parsePanels("{")).toEqual([]);
    expect(parsePanels(null)).toEqual([]);
  });

  test("a panel shows only the charts on offer now, in its order", () => {
    expect(
      panelChartsOnOffer(
        { name: "Labs", charts: ["observations:ldl", "steps"] },
        SUPPORTED,
      ),
    ).toEqual(["steps"]);
  });
});

describe("storage", () => {
  test("one key per subject, apart from the chart choice, and forgotten on lock", async () => {
    const key = await panelMemoryKey("synthetic-subject-1");
    expect(key?.startsWith(YOUR_DAY_PANELS_PREFIX)).toBe(true);
    expect(key).not.toContain("synthetic-subject-1");
    expect(key?.slice(YOUR_DAY_PANELS_PREFIX.length)).toBe(
      (await chartMemoryKey("synthetic-subject-1"))?.split(".").at(-1),
    );
    expect(await panelMemoryKey("synthetic-subject-2")).not.toBe(key);

    const storage = memoryStorage();
    const panels = [{ name: "Morning", charts: ["heart_rate"] }] as const;
    expect(savePanels(storage, key!, panels)).toBe(true);
    expect(readPanels(storage, key!)).toEqual([...panels]);
    // Names and chart ids only, never a reading.
    expect(JSON.parse(storage.data.get(key!)!)).toEqual([...panels]);

    const all = new Map(storage.data);
    const forgettable = {
      get length() {
        return all.size;
      },
      key: (index: number) => [...all.keys()][index] ?? null,
      removeItem: (one: string) => void all.delete(one),
    };
    expect(forgetPersonalMemory(forgettable)).toBe(1);
    expect(all.size).toBe(0);
  });

  test("blocked storage or Web Crypto fails quietly", async () => {
    const blocked: ChartStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readPanels(blocked, "k")).toEqual([]);
    expect(savePanels(blocked, "k", [])).toBe(false);
    expect(savePanels(null, "k", [])).toBe(false);
    expect(
      await panelMemoryKey("s", () => Promise.reject(new Error("no crypto"))),
    ).toBeNull();
  });
});
