import type { StepState } from "@/infrastructure/ui-kit/step-trace-model";

import type { WalkEnd, WalkStepState } from "./full-history-walk";
import { monthLabel, windowMonths } from "./history-windows";
import type { SyncDateWindow } from "./sync-window";

/**
 * What the full-history sync says while it walks and when it settles, kept
 * apart from the view so it can be tested. Plain sentences only: a failed
 * window says it could not sync, never why; the reason is in the server log.
 */

export type HistoryRowState = WalkStepState | "current";

export type HistoryRow = Readonly<{ window: SyncDateWindow; state: HistoryRowState }>;

export type HistoryPhase = "running" | "stopping" | "refreshing" | "settled";

export type HistoryRun = Readonly<{
  vendor: string;
  rows: readonly HistoryRow[];
  phase: HistoryPhase;
  end: WalkEnd | null;
  newest: WalkStepState | null;
}>;

export const ROW_MARKER: Readonly<Record<HistoryRowState, StepState>> = {
  current: "current",
  done: "done",
  empty: "skipped",
  failed: "failed",
};

const ROW_WORDS: Readonly<Record<HistoryRowState, string>> = {
  current: "syncing…",
  done: "done",
  empty: "nothing there",
  failed: "could not sync",
};

/** "Oct–Dec 2026 done". */
export const historyRowLabel = (row: HistoryRow): string =>
  `${windowMonths(row.window)} ${ROW_WORDS[row.state]}`;

const windows = (n: number): string => `${n} ${n === 1 ? "window" : "windows"}`;

const doneRows = (rows: readonly HistoryRow[]): readonly HistoryRow[] =>
  rows.filter((row) => row.state === "done");

const settledLine = (run: HistoryRun): string => {
  const done = doneRows(run.rows);
  const oldest = done.at(-1);
  const reach = oldest ? `, back to ${monthLabel(oldest.window.startDate)}` : "";
  const count = windows(done.length);
  switch (run.end) {
    case "empty":
      return done.length === 0
        ? `${run.vendor} had nothing to sync.`
        : `Full history synced: ${count}${reach}.`;
    case "floor":
      return `Synced ${count}${reach}. A full-history sync goes back five years at most.`;
    case "stopped":
      return run.rows.length > 1
        ? `Stopped after ${count}. Refresh shows the latest window again.`
        : `Stopped after ${count}.`;
    case "failed":
      return `Could not sync every window from ${run.vendor}. ${count} synced; try again later.`;
    default:
      return `Synced ${count}.`;
  }
};

export const historyHeadline = (run: HistoryRun): string => {
  switch (run.phase) {
    case "running":
      return `Syncing full history from ${run.vendor}, 90 days at a time…`;
    case "stopping":
      return "Stopping after this window…";
    case "refreshing":
      return "Syncing the latest window again for the dashboard…";
    case "settled":
      return run.newest === "failed"
        ? `${settledLine(run)} The dashboard may show an older window until Refresh.`
        : settledLine(run);
  }
};
