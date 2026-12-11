"use client";

import { X } from "lucide-react";
import { useMemo } from "react";

import {
  type Category,
  InsightCard,
  IntervalTimeline,
} from "@/infrastructure/charts/kit";
import { localClock, localDayBounds } from "@/packages/query-tools/replay/local-time";

import { useReplayActions, useReplaySnapshot } from "../../replay/replay-provider";
import { YOUR_DAY_COPY } from "../../twin-page-copy";

type IntervalLaneConfig = Readonly<{
  label: string;
  color: string;
  seekLabel?: string;
}>;

export function YourDayIntervalChart<Lane extends string>({
  intervals,
  laneOrder,
  laneDetails,
  label,
  category,
  sentence,
  emptyNote,
  onRemove,
}: Readonly<{
  intervals: readonly Readonly<{
    id: string;
    lane: Lane;
    startMs: number;
    endMs: number;
    source?: string;
  }>[];
  laneOrder: readonly Lane[];
  laneDetails: Readonly<Record<Lane, IntervalLaneConfig>>;
  label: string;
  category: Category;
  sentence: string;
  emptyNote: string;
  onRemove: () => void;
}>) {
  const {
    cursorMs,
    selection: { day, time_zone: zone },
  } = useReplaySnapshot();
  const { seek } = useReplayActions();
  const { start, end } = useMemo(() => localDayBounds(day, zone), [day, zone]);
  const startMs = start.getTime();
  const durationMs = end.getTime() - startMs;
  const lanes = useMemo(
    () =>
      laneOrder.map((lane) => ({
        id: lane,
        ...laneDetails[lane],
        spans: intervals
          .filter((interval) => interval.lane === lane)
          .map(({ id, startMs: from, endMs: to }) => ({
            id,
            from: (from - startMs) / durationMs,
            to: (to - startMs) / durationMs,
          })),
      })),
    [intervals, laneOrder, laneDetails, startMs, durationMs],
  );
  const state = intervals.length ? "default" : "empty";
  const time = (ms: number) => localClock(new Date(ms), zone).time;

  return (
    <InsightCard
      category={category}
      label={label}
      headingLevel={4}
      density="compact"
      state={state}
      sentence={sentence}
      emptyNote={emptyNote}
      interactive={state === "default"}
      bodyClassName="flex min-h-0 flex-1 flex-col"
      headerAction={
        <button
          type="button"
          className="bg-muted text-muted-foreground hover:text-foreground focus-visible:outline-ring grid size-8 shrink-0 place-items-center rounded-md focus-visible:outline-2"
          aria-label={YOUR_DAY_COPY.chart.remove(label)}
          onClick={onRemove}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      }
    >
      {/* The lanes and the list share the card's height: a taller card gives
          the lanes more room, a short one scrolls the list. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="max-h-28 min-h-10 flex-[2] basis-0">
          <IntervalTimeline
            lanes={lanes}
            cursor={(cursorMs - startMs) / durationMs}
            state={state}
            fill
          />
        </div>
        {state === "default" && (
          <ul className="min-h-8 flex-[3] basis-0 overflow-y-auto">
            {intervals.map(({ id, source, lane, startMs, endMs }) => {
              const { label, color, seekLabel = label } = laneDetails[lane];
              const from = time(startMs);
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={`Seek to ${seekLabel} at ${from}${source ? ` (${source})` : ""}`}
                    aria-current={
                      startMs <= cursorMs && cursorMs < endMs ? "time" : undefined
                    }
                    className="hover:bg-muted focus-visible:outline-ring aria-[current=time]:bg-muted flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=time]:font-semibold"
                    onClick={() => seek(startMs)}
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span>
                      {label}
                      {source && (
                        <>
                          {" "}
                          <span className="text-muted-foreground text-xs">{source}</span>
                        </>
                      )}
                    </span>
                    <span className="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums">
                      {from}–{time(endMs)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </InsightCard>
  );
}
