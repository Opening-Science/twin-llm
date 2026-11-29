import { useEffect, useRef } from "react";

import { formatNumber } from "@/infrastructure/format-measure";
import { cn } from "@/infrastructure/ui";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import {
  type Band,
  labelledDate,
  labelledPoints,
  type TenDayColumn,
} from "./ten-days-model";
import { stripScale } from "./ten-days-scale";

/**
 * Two small strips over the ten nights, resting heart rate and HRV: one
 * point per night, the usual band behind it, the selected night shaded.
 * Drawing only: the day row above is the control, so the chart takes no
 * clicks and a screen reader gets the same numbers from the table below it.
 */

const COPY = YOUR_TEN_DAYS_COPY;
const WIDTH = 960;
const LEFT = 8;
const STRIP = 96;
const HEADER = 26;
const AXIS = 46;

type Strip = Readonly<{
  label: string;
  unit: string;
  value: (column: TenDayColumn) => number | null;
  band: (column: TenDayColumn) => Band | null;
  tone: string;
}>;

const STRIPS: readonly Strip[] = [
  {
    label: COPY.resting,
    unit: "bpm",
    value: (column) => column.resting,
    band: (column) => column.restingBand,
    tone: "text-chart-1",
  },
  {
    label: COPY.hrv,
    unit: "ms",
    value: (column) => column.hrv,
    band: (column) => column.hrvBand,
    tone: "text-chart-2",
  },
];

/** Runs of consecutive nights with a value, so a missing night breaks the line. */
const runsOf = (points: readonly (readonly [number, number] | null)[]) =>
  points
    .reduce<readonly (readonly (readonly [number, number])[])[]>(
      (runs, point) => {
        if (point === null) return [...runs, []];
        const last = runs.at(-1) ?? [];
        return [...runs.slice(0, -1), [...last, point]];
      },
      [[]],
    )
    .filter((run) => run.length > 1);

const StripRows = ({
  strip,
  columns,
  selected,
  top,
  slot,
}: Readonly<{
  strip: Strip;
  columns: readonly TenDayColumn[];
  selected: number;
  top: number;
  slot: number;
}>) => {
  const scale = stripScale(
    columns.flatMap((column) => {
      const value = strip.value(column);
      const band = strip.band(column);
      return [
        ...(value === null ? [] : [value]),
        ...(band === null ? [] : [band.low, band.high]),
      ];
    }),
    top + HEADER + 14,
    top + STRIP,
  );
  const cx = (index: number) => LEFT + slot * index + slot / 2;
  const labelled = labelledPoints(columns.map(strip.value), selected);
  const points = columns.map((column, index) => {
    const value = strip.value(column);
    return value === null ? null : ([cx(index), scale(value)] as const);
  });
  return (
    <g className={strip.tone}>
      {columns.map((column, index) => {
        const band = strip.band(column);
        return band === null ? null : (
          <rect
            key={column.day}
            x={LEFT + slot * index + 6}
            width={slot - 12}
            y={scale(band.high)}
            height={Math.max(2, scale(band.low) - scale(band.high))}
            rx={3}
            className="fill-chart-band"
          />
        );
      })}
      {runsOf(points).map((run) => (
        <polyline
          key={run.map(([x]) => x).join("-")}
          points={run.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
        />
      ))}
      {points.map((point, index) => {
        const isSelected = index === selected;
        const value = strip.value(columns[index]!);
        if (point === null || value === null) {
          return (
            <text
              key={columns[index]!.day}
              x={cx(index)}
              y={top + HEADER + (STRIP - HEADER) / 2 + 4}
              textAnchor="middle"
              className="fill-muted-foreground text-[15px]"
            >
              —
            </text>
          );
        }
        const [x, y] = point;
        return (
          <g key={columns[index]!.day}>
            <circle
              cx={x}
              cy={y}
              r={isSelected ? 5.5 : 4}
              fill="currentColor"
              className="stroke-card"
              strokeWidth={2}
            />
            {labelled.has(index) ? (
              <text
                x={x}
                y={y - 11}
                textAnchor="middle"
                className={cn(
                  "text-[14px] tabular-nums",
                  isSelected ? "fill-foreground font-semibold" : "fill-muted-foreground",
                )}
              >
                {formatNumber(value, 0)}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
};

export const TenDaysChart = ({
  columns,
  selected,
}: Readonly<{ columns: readonly TenDayColumn[]; selected: number }>) => {
  const slot = (WIDTH - LEFT * 2) / Math.max(1, columns.length);
  const height = STRIPS.length * (STRIP + 12) + AXIS;
  const axisTop = height - AXIS + 14;
  const box = useRef<HTMLDivElement>(null);
  // On a narrow screen the chart scrolls sideways: keep the selected night in view.
  useEffect(() => {
    const node = box.current;
    if (!node || node.scrollWidth <= node.clientWidth) return;
    const centre = ((selected + 0.5) / Math.max(1, columns.length)) * node.scrollWidth;
    node.scrollLeft = centre - node.clientWidth / 2;
  }, [selected, columns.length]);
  return (
    <div className="relative">
      {/* The strip names sit outside the drawing, so they stay put while it scrolls. */}
      {STRIPS.map((strip, index) => (
        <p
          key={strip.label}
          className="ten-days-strip-label"
          style={{ top: `${((index * (STRIP + 12)) / height) * 100}%` }}
        >
          {strip.label}
          <span className="text-muted-foreground font-normal"> · {strip.unit}</span>
        </p>
      ))}
      <div className="overflow-x-auto" ref={box}>
        <svg
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="block w-full min-w-[44rem]"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x={LEFT + slot * selected + 2}
            y={2}
            width={slot - 4}
            height={height - 4}
            rx={8}
            className="fill-muted"
          />
          {STRIPS.map((strip, index) => (
            <StripRows
              key={strip.label}
              strip={strip}
              columns={columns}
              selected={selected}
              top={index * (STRIP + 12)}
              slot={slot}
            />
          ))}
          {columns.map((column, index) =>
            !labelledDate(columns.length, index, selected) ? null : (
              <text
                key={column.day}
                x={LEFT + slot * index + slot / 2}
                y={axisTop}
                textAnchor="middle"
                className={cn(
                  "text-[14px]",
                  index === selected
                    ? "fill-foreground font-semibold"
                    : "fill-muted-foreground",
                )}
              >
                <tspan x={LEFT + slot * index + slot / 2}>{column.weekday}</tspan>
                <tspan x={LEFT + slot * index + slot / 2} dy={17}>
                  {column.date}
                </tspan>
              </text>
            ),
          )}
        </svg>
      </div>
    </div>
  );
};
