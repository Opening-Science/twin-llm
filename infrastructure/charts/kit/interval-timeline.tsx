"use client";

import { useMemo } from "react";

import type { ChartState } from "./types";

export type IntervalSpan = Readonly<{
  id: string;
  /** Half-open interval on a shared axis normalized to [0, 1]. */
  from: number;
  to: number;
}>;

export type IntervalLane = Readonly<{
  id: string;
  label: string;
  color: string;
  spans: readonly IntervalSpan[];
}>;

function stackSpans(spans: readonly IntervalSpan[]) {
  const ends: number[] = [];
  const marks = [...spans]
    .sort((a, b) => a.from - b.from)
    .map((span) => {
      const available = ends.findIndex((end) => end <= span.from);
      const row = available === -1 ? ends.length : available;
      ends[row] = span.to;
      return { ...span, row };
    });
  return { marks, rows: Math.max(1, ends.length) };
}

/** Visual companion to the caller's accessible summary or interval controls. */
export function IntervalTimeline({
  lanes,
  cursor,
  state = "default",
  fill = false,
}: Readonly<{
  lanes: readonly IntervalLane[];
  cursor?: number;
  state?: ChartState;
  /** Grow the lanes to fill the parent's height, each at least as tall as its rows. */
  fill?: boolean;
}>) {
  const tracks = useMemo(
    () =>
      lanes.map((lane) => ({
        ...lane,
        ...stackSpans(state === "default" ? lane.spans : []),
      })),
    [lanes, state],
  );
  return (
    <div
      data-state={state}
      className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 ${fill ? "h-full items-stretch" : "items-center"}`}
      style={
        fill
          ? {
              gridTemplateRows: tracks
                .map(({ rows }) => `minmax(${rows * 8}px, ${rows}fr)`)
                .join(" "),
            }
          : undefined
      }
      aria-hidden="true"
    >
      {tracks.map(({ id, label, color, marks, rows }) => (
        <div key={id} className="contents">
          <span className="text-muted-foreground self-center text-xs">{label}</span>
          <div
            className={
              state === "loading"
                ? "bg-chart-track rounded-sm motion-safe:animate-pulse"
                : "bg-chart-track relative overflow-hidden rounded-sm"
            }
            style={fill ? { minHeight: rows * 8 } : { height: rows * 8 }}
          >
            {marks.map(({ id, from, to, row }) => (
              <span
                key={id}
                className="absolute"
                style={{
                  left: `${from * 100}%`,
                  width: `${(to - from) * 100}%`,
                  top: `${(row / rows) * 100}%`,
                  height: fill
                    ? `calc(${100 / rows}% - ${rows === 1 ? 0 : 1}px)`
                    : rows === 1
                      ? 8
                      : 7,
                  backgroundColor: color,
                }}
              />
            ))}
            {state === "default" && cursor !== undefined && (
              <span
                className="bg-foreground absolute inset-y-0 w-0.5 -translate-x-1/2"
                style={{ left: `${cursor * 100}%` }}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
