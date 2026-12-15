import { StepMarker } from "@/infrastructure/ui-kit/step-trace";

import {
  historyHeadline,
  historyRowLabel,
  ROW_MARKER,
  type HistoryRun,
} from "./history-sync-copy";

/**
 * A full-history sync's progress, one line per window, newest first, with
 * the step trace's markers and list styles (globals.css, `.step-trace*`).
 * The headline is a polite live region, so a screen reader hears the walk
 * start, stop and settle without hearing every window.
 */
export const HistorySyncProgress = ({ run }: Readonly<{ run: HistoryRun }>) => (
  <div className="step-trace" data-state={run.phase === "settled" ? "done" : "working"}>
    <p role="status" aria-live="polite" className="text-muted-foreground">
      {historyHeadline(run)}
    </p>
    {run.rows.length > 0 && (
      <ol aria-label="History windows" className="step-trace-list">
        {run.rows.map((row) => (
          <li
            key={row.window.endDate}
            className="step-trace-step"
            data-state={ROW_MARKER[row.state]}
          >
            <StepMarker state={ROW_MARKER[row.state]} />
            <div className="min-w-0 flex-1">{historyRowLabel(row)}</div>
          </li>
        ))}
      </ol>
    )}
  </div>
);
