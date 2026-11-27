import { formatNumber } from "@/infrastructure/format-measure";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { stripScale } from "./ten-days-scale";
import { type DayStrip } from "./ten-days-strip";

/**
 * The selected day's heart rate from midnight to midnight, with the night
 * before waking shaded and its lowest reading marked. Drawing only; the
 * card around it gives the same numbers as text.
 */

const COPY = YOUR_TEN_DAYS_COPY;
const WIDTH = 960;
const HEIGHT = 150;
const TOP = 22;
const BOTTOM = 118;
const LEFT = 8;
const RIGHT = WIDTH - 8;

export const TenDaysDayStrip = ({ strip }: Readonly<{ strip: DayStrip }>) => {
  const values = strip.segments.flatMap((run) => run.map((point) => point.value));
  if (values.length === 0) {
    return <p className="text-muted-foreground text-sm">{COPY.stripNone}</p>;
  }
  const x = (min: number) => LEFT + (min / strip.length) * (RIGHT - LEFT);
  const y = stripScale(values, TOP, BOTTOM);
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
        {strip.low === null ? null : (
          <g>
            <circle
              cx={x(strip.low.min)}
              cy={y(strip.low.value)}
              r={5}
              fill="currentColor"
              className="stroke-card"
              strokeWidth={2}
            />
            <text
              x={x(strip.low.min)}
              y={y(strip.low.value) + 20}
              textAnchor="middle"
              className="fill-foreground text-[14px] font-semibold tabular-nums"
            >
              {formatNumber(strip.low.value, 0)}
            </text>
          </g>
        )}
        {strip.ticks.map((tick, index) => (
          <text
            key={tick.label}
            x={x(tick.min)}
            y={HEIGHT - 4}
            textAnchor={
              index === 0 ? "start" : index === strip.ticks.length - 1 ? "end" : "middle"
            }
            className="fill-muted-foreground text-[14px] tabular-nums"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
};
