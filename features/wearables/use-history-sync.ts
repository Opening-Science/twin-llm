"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { isoLocalDate } from "@/infrastructure/format-measure";

import { SOURCE_LABEL, type WearableSource } from "./dashboard-headings";
import { syncWindowVia, walkHistory, type WalkStep } from "./full-history-walk";
import type { HistoryRow, HistoryRun } from "./history-sync-copy";
import { historyFloor, historyWindows } from "./history-windows";

/**
 * Runs a full-history sync (#1053) from the browser: each window is one POST
 * to `/api/<provider>/sync`, the route the single-window sync uses, so the
 * ledger row, audit row and stored snapshot happen there exactly as before.
 * Stop is a flag the walk reads before each window. Leaving the page stops
 * the walk too, so no request goes out for a screen nobody is looking at.
 */

const settle = (rows: readonly HistoryRow[], step: WalkStep): readonly HistoryRow[] =>
  rows.map((row) => (row.window === step.window ? { ...row, state: step.state } : row));

export const useHistorySync = (onSettled: (source: WearableSource) => Promise<void>) => {
  const [run, setRun] = useState<HistoryRun | null>(null);
  const stopRef = useRef(false);

  useEffect(
    () => () => {
      stopRef.current = true;
    },
    [],
  );

  const update = (change: (current: HistoryRun) => HistoryRun) =>
    setRun((current) => (current === null ? current : change(current)));

  const start = useCallback(
    async (source: WearableSource) => {
      stopRef.current = false;
      const today = isoLocalDate();
      setRun({
        vendor: SOURCE_LABEL[source],
        rows: [],
        phase: "running",
        end: null,
        newest: null,
      });
      const result = await walkHistory({
        windows: historyWindows(historyFloor(today) ?? today, today),
        syncWindow: syncWindowVia((init) => fetch(`/api/${source}/sync`, init)),
        stopped: () => stopRef.current,
        onStart: (window) =>
          update((current) => ({
            ...current,
            rows: [...current.rows, { window, state: "current" }],
          })),
        onStep: (step) =>
          update((current) => ({ ...current, rows: settle(current.rows, step) })),
        onRefresh: () => update((current) => ({ ...current, phase: "refreshing" })),
      });
      update((current) => ({
        ...current,
        phase: "settled",
        end: result.end,
        newest: result.newest,
      }));
      await onSettled(source);
    },
    [onSettled],
  );

  const stop = useCallback(() => {
    stopRef.current = true;
    update((current) =>
      current.phase === "running" ? { ...current, phase: "stopping" } : current,
    );
  }, []);

  const running = run !== null && run.phase !== "settled";
  return { run, running, start, stop };
};
