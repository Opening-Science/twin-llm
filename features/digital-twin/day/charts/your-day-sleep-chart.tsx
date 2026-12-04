"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { Hypnogram, InsightCard } from "@/infrastructure/charts/kit";
import { localClock } from "@/packages/query-tools/replay/local-time";

import { useReplayActions, useReplaySnapshot } from "../../replay/replay-provider";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { SLEEP_STAGE_DETAILS, type SleepPeriod } from "./sleep-stage-chart";

const STAGE_COLORS = {
  awake: SLEEP_STAGE_DETAILS.awake.marker,
  rem: SLEEP_STAGE_DETAILS.rem.marker,
  core: SLEEP_STAGE_DETAILS.light.marker,
  deep: SLEEP_STAGE_DETAILS.deep.marker,
};
const minutes = (ms: number) => ms / 60_000;

export function YourDaySleepChart({
  periods,
  synthetic,
  onRemove,
}: Readonly<{
  periods: readonly SleepPeriod[];
  synthetic: boolean;
  onRemove: () => void;
}>) {
  const { cursorMs, selection } = useReplaySnapshot();
  const { seek } = useReplayActions();
  const active = periods.find(
    ({ startMs, endMs }) => startMs <= cursorMs && cursorMs < endMs,
  );
  const [view, setView] = useState({ activeId: active?.id, shownId: active?.id });
  let shownId = view.shownId;
  // Follow period boundaries without overriding a preview on every replay tick.
  if (active?.id !== view.activeId) {
    shownId = active?.id ?? shownId;
    setView({ activeId: active?.id, shownId });
  }
  const period = periods.find(({ id }) => id === shownId) ?? periods[0];
  const time = (ms: number) => localClock(new Date(ms), selection.time_zone).time;

  return (
    <InsightCard
      category="sleep"
      label="Sleep"
      headingLevel={4}
      density="compact"
      state={period ? "default" : "empty"}
      sentence={synthetic ? "Synthetic sleep stages" : "Sleep stages"}
      emptyNote="No sleep stages for this date."
      interactive={!!period}
      headerAction={
        <div className="flex items-center gap-2">
          {period && periods.length > 1 && (
            <select
              aria-label={YOUR_DAY_COPY.chart.sleepPeriod}
              className="border-input bg-background focus-visible:outline-ring max-w-full rounded-md border px-2 py-1 text-xs focus-visible:outline-2"
              value={period.id}
              onChange={(event) =>
                setView({ activeId: active?.id, shownId: event.currentTarget.value })
              }
            >
              {periods.map(({ id, startMs, endMs }) => (
                <option key={id} value={id}>
                  {time(startMs)}–{time(endMs)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="bg-muted text-muted-foreground hover:text-foreground focus-visible:outline-ring grid size-8 shrink-0 place-items-center rounded-md focus-visible:outline-2"
            aria-label={YOUR_DAY_COPY.chart.remove("Sleep")}
            onClick={onRemove}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      }
    >
      {period && (
        <Hypnogram
          key={period.id}
          category="sleep"
          compact
          connectStages={false}
          coreWord="Light"
          stageColors={STAGE_COLORS}
          spans={period.stages.map(({ stage, startMs, endMs }) => ({
            stage: stage === "light" ? "core" : stage,
            start: minutes(startMs),
            end: minutes(endMs),
            readout: `${SLEEP_STAGE_DETAILS[stage].label}, ${time(startMs)}–${time(endMs)}`,
          }))}
          axis={[time(period.startMs), time(period.endMs)]}
          replay={{
            domain: [minutes(period.startMs), minutes(period.endMs)],
            cursor: minutes(cursorMs),
            onSeek: (minute) => seek(Math.round(minute * 60_000)),
          }}
        />
      )}
    </InsightCard>
  );
}
