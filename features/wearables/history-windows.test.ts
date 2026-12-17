import { describe, expect, test } from "bun:test";

import { historyFloor, historyWindows, windowMonths } from "./history-windows";
import { resolveSyncDateWindow } from "./sync-window";

describe("historyWindows", () => {
  test("one day is one window of that day", () => {
    expect(historyWindows("2026-12-15", "2026-12-15")).toEqual([
      { startDate: "2026-12-15", endDate: "2026-12-15" },
    ]);
  });

  test("exactly 90 days is one window", () => {
    expect(historyWindows("2026-09-17", "2026-12-15")).toEqual([
      { startDate: "2026-09-17", endDate: "2026-12-15" },
    ]);
  });

  test("91 days is a full window and then the one day left", () => {
    expect(historyWindows("2026-09-16", "2026-12-15")).toEqual([
      { startDate: "2026-09-17", endDate: "2026-12-15" },
      { startDate: "2026-09-16", endDate: "2026-09-16" },
    ]);
  });

  test("windows are consecutive, newest first, the oldest cut at the earliest day", () => {
    expect(historyWindows("2026-05-01", "2026-12-15")).toEqual([
      { startDate: "2026-09-17", endDate: "2026-12-15" },
      { startDate: "2026-06-19", endDate: "2026-09-16" },
      { startDate: "2026-05-01", endDate: "2026-06-18" },
    ]);
  });

  test("a leap year's 29 February counts as one more day", () => {
    // 1 Jan to 30 Mar 2024 is 31 + 29 + 30 = 90 days.
    expect(historyWindows("2024-01-01", "2024-03-30")).toEqual([
      { startDate: "2024-01-01", endDate: "2024-03-30" },
    ]);
    expect(historyWindows("2024-01-01", "2024-03-31")).toEqual([
      { startDate: "2024-01-02", endDate: "2024-03-31" },
      { startDate: "2024-01-01", endDate: "2024-01-01" },
    ]);
    // The same dates in a common year are one day shorter.
    expect(historyWindows("2025-01-01", "2025-03-31")).toEqual([
      { startDate: "2025-01-01", endDate: "2025-03-31" },
    ]);
  });

  test("a window that ends on 29 February", () => {
    // 2 Dec to 29 Feb is 30 + 31 + 29 = 90 days; a day earlier is a second window.
    expect(historyWindows("2023-12-02", "2024-02-29")).toEqual([
      { startDate: "2023-12-02", endDate: "2024-02-29" },
    ]);
    expect(historyWindows("2023-12-01", "2024-02-29")).toEqual([
      { startDate: "2023-12-02", endDate: "2024-02-29" },
      { startDate: "2023-12-01", endDate: "2023-12-01" },
    ]);
  });

  test("every window is one the sync route accepts as sent", () => {
    const windows = historyWindows("2021-12-15", "2026-12-15");
    expect(windows.length).toBe(21);
    expect(windows.map((window) => resolveSyncDateWindow(window))).toEqual([...windows]);
    // Five years with two leap days is 1,827 days: 20 full windows and 27 days.
    expect(windows.at(-1)).toEqual({ startDate: "2021-12-15", endDate: "2022-01-10" });
  });

  test("a reversed or malformed range has no windows", () => {
    expect(historyWindows("2026-12-16", "2026-12-15")).toEqual([]);
    expect(historyWindows("2026-02-30", "2026-12-15")).toEqual([]);
    expect(historyWindows("2026-01-01", "today")).toEqual([]);
  });
});

describe("historyFloor", () => {
  test("is the same date five years back", () => {
    expect(historyFloor("2026-12-15")).toBe("2021-12-15");
  });

  test("29 February with no twin rolls on to 1 March", () => {
    expect(historyFloor("2028-02-29")).toBe("2023-03-01");
  });

  test("a malformed day has no floor", () => {
    expect(historyFloor("2026-13-01")).toBeNull();
  });
});

describe("windowMonths", () => {
  test("names the months, and the year once when it is the same", () => {
    expect(windowMonths({ startDate: "2026-10-01", endDate: "2026-12-29" })).toBe(
      "Oct–Dec 2026",
    );
    expect(windowMonths({ startDate: "2025-11-20", endDate: "2026-02-17" })).toBe(
      "Nov 2025–Feb 2026",
    );
    expect(windowMonths({ startDate: "2026-10-03", endDate: "2026-10-03" })).toBe(
      "Oct 2026",
    );
  });
});
