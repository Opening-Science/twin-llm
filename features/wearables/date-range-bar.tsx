"use client";

import type { ReactNode } from "react";

import { isoLocalDate } from "@/infrastructure/format-measure";
import { Button } from "@/infrastructure/ui-kit/button";
import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";

import { pickEndDate, pickStartDate, windowLimits } from "./sync-window";

export type DateRangeValue = Readonly<{
  startDate: string;
  endDate: string;
}>;

const PRESETS = [
  { id: "7", label: "7 days", days: 7 },
  { id: "14", label: "14 days", days: 14 },
  { id: "30", label: "30 days", days: 30 },
] as const;

const rangeForDays = (days: number): DateRangeValue => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (days - 1));
  return {
    startDate: isoLocalDate(start),
    endDate: isoLocalDate(end),
  };
};

export const defaultDateRange = (): DateRangeValue => rangeForDays(14);

type DateRangeBarProps = {
  readonly value: DateRangeValue;
  readonly onChange: (next: DateRangeValue) => void;
  readonly onApplySync: () => void;
  readonly syncing: boolean;
  readonly canSync: boolean;
  /** Full-history sync (#1053): walks back 90 days at a time until the vendor has nothing. */
  readonly history: Readonly<{
    canStart: boolean;
    running: boolean;
    stopping: boolean;
    onStart: () => void;
    onStop: () => void;
    progress: ReactNode;
  }>;
};

export const DateRangeBar = ({
  value,
  onChange,
  onApplySync,
  syncing,
  canSync,
  history,
}: DateRangeBarProps) => {
  const activePreset = PRESETS.find((p) => {
    const r = rangeForDays(p.days);
    return r.startDate === value.startDate && r.endDate === value.endDate;
  });
  const today = isoLocalDate();
  const { startMin, endMax } = windowLimits(value, today);

  return (
    <div className="surface mt-6 px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <p className="text-eyebrow">Timeline</p>
          <p className="text-muted-foreground mt-1 text-sm">
            Filter the dashboard and re-sync this window (max 90 days), or sync the full
            history 90 days at a time.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SegmentedControl
            label="Preset ranges"
            size="sm"
            options={PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))}
            value={activePreset?.id ?? null}
            onChange={(id) => {
              const preset = PRESETS.find((p) => p.id === id);
              if (preset) onChange(rangeForDays(preset.days));
            }}
          />
          <label className="text-muted-foreground text-caption flex flex-col gap-0.5">
            From
            <input
              type="date"
              min={startMin}
              max={value.endDate}
              value={value.startDate}
              onChange={(e) => onChange(pickStartDate(value, e.target.value))}
              className="border-input bg-background text-foreground rounded-md border px-2 py-1 font-mono text-xs"
            />
          </label>
          <label className="text-muted-foreground text-caption flex flex-col gap-0.5">
            To
            <input
              type="date"
              min={value.startDate}
              max={endMax}
              value={value.endDate}
              onChange={(e) => onChange(pickEndDate(value, e.target.value, today))}
              className="border-input bg-background text-foreground rounded-md border px-2 py-1 font-mono text-xs"
            />
          </label>
          <Button size="sm" disabled={!canSync || syncing} onClick={onApplySync}>
            {syncing ? "Syncing…" : "Sync window"}
          </Button>
          {history.running ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={history.stopping}
              onClick={history.onStop}
            >
              {history.stopping ? "Stopping…" : "Stop"}
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={!history.canStart || syncing}
              onClick={history.onStart}
            >
              Sync full history
            </Button>
          )}
        </div>
      </div>
      {history.progress}
    </div>
  );
};
