import { describe, expect, test } from "bun:test";

import {
  historyHeadline,
  historyRowLabel,
  type HistoryRow,
  type HistoryRun,
} from "./history-sync-copy";

const OCT_DEC = { startDate: "2026-09-17", endDate: "2026-12-15" } as const;
const JUN_SEP = { startDate: "2026-06-19", endDate: "2026-09-16" } as const;
const MAR_JUN = { startDate: "2026-03-21", endDate: "2026-06-18" } as const;

const run = (overrides: Partial<HistoryRun>): HistoryRun => ({
  vendor: "Whoop",
  rows: [],
  phase: "settled",
  end: null,
  newest: null,
  ...overrides,
});

const rows: readonly HistoryRow[] = [
  { window: OCT_DEC, state: "done" },
  { window: JUN_SEP, state: "done" },
  { window: MAR_JUN, state: "empty" },
];

describe("historyRowLabel", () => {
  test("names the window's months and what happened", () => {
    expect(historyRowLabel({ window: OCT_DEC, state: "done" })).toBe("Sep–Dec 2026 done");
    expect(historyRowLabel({ window: JUN_SEP, state: "current" })).toBe(
      "Jun–Sep 2026 syncing…",
    );
    expect(historyRowLabel({ window: MAR_JUN, state: "empty" })).toBe(
      "Mar–Jun 2026 nothing there",
    );
    expect(historyRowLabel({ window: MAR_JUN, state: "failed" })).toBe(
      "Mar–Jun 2026 could not sync",
    );
  });
});

describe("historyHeadline", () => {
  test("while it walks", () => {
    expect(historyHeadline(run({ phase: "running" }))).toBe(
      "Syncing full history from Whoop, 90 days at a time…",
    );
    expect(historyHeadline(run({ phase: "stopping" }))).toBe(
      "Stopping after this window…",
    );
    expect(historyHeadline(run({ phase: "refreshing" }))).toBe(
      "Syncing the latest window again for the dashboard…",
    );
  });

  test("ended on an empty window", () => {
    expect(historyHeadline(run({ rows, end: "empty", newest: "done" }))).toBe(
      "Full history synced: 2 windows, back to Jun 2026.",
    );
    expect(
      historyHeadline(run({ rows: [{ window: OCT_DEC, state: "empty" }], end: "empty" })),
    ).toBe("Whoop had nothing to sync.");
  });

  test("reached the floor", () => {
    expect(
      historyHeadline(run({ rows: rows.slice(0, 2), end: "floor", newest: "done" })),
    ).toBe(
      "Synced 2 windows, back to Jun 2026. A full-history sync goes back five years at most.",
    );
  });

  test("stopped", () => {
    expect(historyHeadline(run({ rows: rows.slice(0, 2), end: "stopped" }))).toBe(
      "Stopped after 2 windows. Refresh shows the latest window again.",
    );
    expect(historyHeadline(run({ rows: rows.slice(0, 1), end: "stopped" }))).toBe(
      "Stopped after 1 window.",
    );
  });

  test("a failed window, never with the reason", () => {
    expect(
      historyHeadline(
        run({
          rows: [rows[0]!, { window: JUN_SEP, state: "failed" }],
          end: "failed",
        }),
      ),
    ).toBe("Could not sync every window from Whoop. 1 window synced; try again later.");
  });

  test("the closing re-sync failed", () => {
    expect(historyHeadline(run({ rows, end: "empty", newest: "failed" }))).toBe(
      "Full history synced: 2 windows, back to Jun 2026. The dashboard may show an older window until Refresh.",
    );
  });
});
