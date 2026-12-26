"use client";

import { cn } from "@/infrastructure/ui";

import { categoryTextClass } from "../category-token";
import { ChartTooltip, useMeasuredWidth } from "../chart-frame";
import { ComparisonPair } from "./c04-comparison-pair";
import { ChartFocusFrame, ChartGroup, useChartFocus } from "./chart-focus";
import type { TrendTileProps } from "./types";

const HEIGHT = 56;
/** Room for the marked point and its ring at every edge. */
const PAD = 6;

type Point = Readonly<{ index: number; x: number; y: number }>;

/**
 * The points of a trend in a `width` by `height` box, highest at the top, on
 * one scale with the usual band. A missing day breaks the line into runs, so
 * no gap is ever joined. Values that are all equal sit in the middle.
 */
export const trendLine = (
  values: readonly (number | null)[],
  band: Readonly<{ low: number; high: number }> | null,
  { width, height }: Readonly<{ width: number; height: number }>,
): Readonly<{
  runs: readonly (readonly Point[])[];
  band: Readonly<{ top: number; bottom: number }> | null;
}> => {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return { runs: [], band: null };
  const scale = band ? [...present, band.low, band.high] : present;
  const low = Math.min(...scale);
  const span = Math.max(...scale) - low;
  const y = (value: number) =>
    span === 0 ? height / 2 : PAD + (1 - (value - low) / span) * (height - 2 * PAD);
  // One day sits at the right, where the latest day always is.
  const x = (index: number) =>
    values.length === 1
      ? width - PAD
      : PAD + (index / (values.length - 1)) * (width - 2 * PAD);
  const runs: Point[][] = [[]];
  values.forEach((value, index) => {
    if (value === null) runs.push([]);
    else runs.at(-1)!.push({ index, x: x(index), y: y(value) });
  });
  return {
    runs: runs.filter((run) => run.length > 0),
    band: band ? { top: y(band.high), bottom: y(band.low) } : null,
  };
};

/** The day nearest `x`, by the same spacing `trendLine` draws with. */
const nearestDay = (x: number, width: number, count: number): number | null => {
  if (count === 0) return null;
  if (count === 1) return 0;
  const share = (x - PAD) / Math.max(1, width - 2 * PAD);
  return Math.min(count - 1, Math.max(0, Math.round(share * (count - 1))));
};

/**
 * C20: today and usual as numbers, then a small line of the days so far with
 * the usual range as a grey band behind it. The band is named in words above
 * the plot, the latest day is marked, and only the first and last date are
 * written: the exact values are one hover, tap or arrow key away, and in a
 * table for a screen reader.
 */
export const TrendTile = ({
  category,
  state = "default",
  label,
  today,
  reference,
  days,
  band,
  span,
  axis,
  missing,
  measure,
  defaultFocus,
}: TrendTileProps) => {
  const [ref, width] = useMeasuredWidth(320);
  const live = state === "default" && days.length > 0;
  const focus = useChartFocus({
    count: days.length,
    pick: (x, _y, box) => nearestDay(x, box, days.length),
    defaultFocus,
  });
  const line = trendLine(
    days.map((day) => day.value),
    band,
    { width, height: HEIGHT },
  );
  const points = line.runs.flat();
  const last = points.at(-1);
  const focused = live && focus.index !== null ? days[focus.index]! : null;
  const at = focused ? points.find((point) => point.index === focus.index) : undefined;
  const anchor = focused
    ? {
        x:
          at?.x ??
          PAD + (focus.index! / Math.max(1, days.length - 1)) * (width - 2 * PAD),
        y: at?.y ?? HEIGHT / 2,
      }
    : null;
  const said = focused ? (focused.readout ?? missing) : null;

  const plot = (
    <svg
      aria-hidden="true"
      focusable="false"
      width={width}
      height={HEIGHT}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      className={cn("block w-full overflow-visible", categoryTextClass(category))}
    >
      {live ? (
        <>
          {line.band ? (
            <rect
              x={0}
              y={line.band.top}
              width={width}
              height={Math.max(2, line.band.bottom - line.band.top)}
              rx={4}
              className="fill-chart-reference"
              fillOpacity={0.18}
            />
          ) : null}
          {anchor ? (
            <line
              x1={anchor.x}
              x2={anchor.x}
              y1={0}
              y2={HEIGHT}
              className="stroke-chart-reference"
              strokeWidth={1}
            />
          ) : null}
          {line.runs.map((run) =>
            run.length === 1 ? (
              <circle
                key={run[0]!.index}
                cx={run[0]!.x}
                cy={run[0]!.y}
                r={2}
                className="fill-current"
              />
            ) : (
              <polyline
                key={run[0]!.index}
                points={run.map(({ x, y }) => `${x},${y}`).join(" ")}
                className="stroke-current"
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ),
          )}
          {[last, at].map((point, i) =>
            point && (i === 0 || point !== last) ? (
              <circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={5}
                className="stroke-card fill-current"
                strokeWidth={2}
              />
            ) : null,
          )}
        </>
      ) : (
        <rect
          x={0}
          y={HEIGHT / 2 - 8}
          width={width}
          height={16}
          rx={8}
          className={
            state === "loading"
              ? "fill-chart-track motion-safe:animate-pulse"
              : "stroke-chart-reference fill-none"
          }
          strokeWidth={state === "loading" ? undefined : 1.5}
        />
      )}
    </svg>
  );

  return (
    <ChartGroup
      label={live ? undefined : label}
      className="flex flex-col gap-3"
      data-state={state}
    >
      <ComparisonPair
        category={category}
        state={state}
        today={today}
        reference={reference}
      />
      <div className="text-muted-foreground text-axis font-mono tabular-nums">
        <div className="mb-1 flex min-h-4 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>{live ? span : null}</span>
          {live && band ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="bg-chart-reference inline-block h-2 w-3 shrink-0 rounded-xs opacity-35"
              />
              {band.label}
            </span>
          ) : null}
        </div>
        <div ref={ref} className="relative">
          {live ? (
            <>
              <ChartFocusFrame focus={focus} label={`${label}: ${span}`}>
                {plot}
              </ChartFocusFrame>
              <div aria-hidden="true">
                <ChartTooltip anchor={anchor} chart={{ width, height: HEIGHT }}>
                  {focused ? (
                    <p className="flex gap-2 whitespace-nowrap">
                      <span className="text-muted-foreground">{focused.day}</span>
                      <span className="text-foreground">{said}</span>
                    </p>
                  ) : null}
                </ChartTooltip>
              </div>
              <p id={focus.readoutId} aria-live="polite" className="sr-only">
                {focused ? `${focused.day} · ${said}` : null}
              </p>
              <div className="sr-only">
                <table>
                  <caption>{`${label}: ${span}`}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">{measure}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map(({ day, readout }) => (
                      <tr key={day}>
                        <th scope="row">{day}</th>
                        <td>{readout ?? missing}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            plot
          )}
        </div>
        <div aria-hidden="true" className="mt-1 flex min-h-4 justify-between gap-4">
          {live ? (
            <>
              <span>{days.length > 1 ? axis[0] : null}</span>
              <span>{axis[1]}</span>
            </>
          ) : null}
        </div>
      </div>
    </ChartGroup>
  );
};
