import { niceTicks } from "@/infrastructure/charts/chart-geometry";
import { formatNumber } from "@/infrastructure/format-measure";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { stripScale } from "./ten-days-scale";
import { type DayStrip } from "./ten-days-strip";

/**
 * The selected day's heart rate from midnight to midnight, with the night
 * before waking shaded, its lowest reading and the day's highest marked,
 * and a few faint reference lines with their values for scale. Drawing
 * only; the card around it gives the same numbers as text.
 */

const COPY = YOUR_TEN_DAYS_COPY;
const WIDTH = 960;
const HEIGHT = 150;
const TOP = 22;
const BOTTOM = 118;
const LEFT = 44;
const RIGHT = WIDTH - 8;

export const TenDaysDayStrip = ({ strip }: Readonly<{ strip: DayStrip }>) => {
  const values = strip.segments.flatMap((run) => run.map((point) => point.value));
  if (values.length === 0) {
    return <p className="text-muted-foreground text-sm">{COPY.stripNone}</p>;
  }
  const x = (min: number) => LEFT + (min / strip.length) * (RIGHT - LEFT);
  const y = stripScale(values, TOP, BOTTOM);
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const references = niceTicks(lowest, highest, 3).filter(
    (tick) => tick >= lowest && tick <= highest,
  );
  const marks = [
    ...(strip.low === null ? [] : [{ point: strip.low, below: true }]),
    ...(strip.high === null ? [] : [{ point: strip.high, below: false }]),
  ];
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="text-chart-1 block w-full min-w-[40rem]"
        aria-hidden="true"
        focusable="false"
      >
        {strip.night === null ? null : (
          <g>
            <rect
              x={x(strip.night.from)}
              y={TOP - 14}
              width={Math.max(0, x(strip.night.to) - x(strip.night.from))}
              height={BOTTOM - TOP + 20}
              rx={6}
              className="fill-muted"
            />
            <text
              x={x(strip.night.from) + 8}
              y={TOP - 1}
              className="fill-muted-foreground text-[14px]"
            >
              {COPY.stripNight}
            </text>
          </g>
        )}
        {references.map((value) => (
          <g key={value}>
            <line
              x1={LEFT}
              x2={RIGHT}
              y1={y(value)}
              y2={y(value)}
              className="stroke-border"
              strokeDasharray="2 4"
            />
            <text
              x={LEFT - 8}
              y={y(value) + 5}
              textAnchor="end"
              className="fill-muted-foreground font-mono text-[13px] tabular-nums"
            >
              {formatNumber(value, 0)}
            </text>
          </g>
        ))}
        {strip.segments.map((run) => (
          <polyline
            key={`${run[0]?.min ?? 0}`}
            points={run.map((point) => `${x(point.min)},${y(point.value)}`).join(" ")}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        ))}
        {marks.map(({ point, below }) => (
          <g key={below ? "low" : "high"}>
            <circle
              cx={x(point.min)}
              cy={y(point.value)}
              r={5}
              fill="currentColor"
              className="stroke-card"
              strokeWidth={2}
            />
            <text
              x={x(point.min)}
              y={y(point.value) + (below ? 20 : -10)}
              textAnchor="middle"
              className="fill-foreground font-mono text-[14px] tabular-nums"
            >
              {formatNumber(point.value, 0)}
            </text>
          </g>
        ))}
        {strip.ticks.map((tick, index) => (
          <text
            key={tick.label}
            x={x(tick.min)}
            y={HEIGHT - 4}
            textAnchor={
              index === 0 ? "start" : index === strip.ticks.length - 1 ? "end" : "middle"
            }
            className="fill-muted-foreground font-mono text-[13px] tabular-nums"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
};
