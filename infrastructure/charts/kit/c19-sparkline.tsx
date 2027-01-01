"use client";

import { categoryTextClass } from "../category-token";
import type { SparklineProps } from "./types";

const WIDTH = 64;
const HEIGHT = 20;
const PAD = 2;

/**
 * The points of a sparkline in a WIDTH × HEIGHT box, highest at the top; a
 * missing value breaks the line into runs, so no gap is ever joined.
 */
export const sparkRuns = (
  values: readonly (number | null)[],
): readonly (readonly (readonly [number, number])[])[] => {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return [];
  const low = Math.min(...present);
  const high = Math.max(...present);
  const span = high - low || 1;
  const step = values.length > 1 ? (WIDTH - 2 * PAD) / (values.length - 1) : 0;
  const runs: (readonly [number, number])[][] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (runs.at(-1)?.length) runs.push([]);
      return;
    }
    const point = [
      Math.round((PAD + index * step) * 10) / 10,
      Math.round((PAD + (1 - (value - low) / span) * (HEIGHT - 2 * PAD)) * 10) / 10,
    ] as const;
    if (runs.length === 0) runs.push([]);
    runs.at(-1)!.push(point);
  });
  return runs.filter((run) => run.length > 0);
};

/**
 * C19: a tiny line for a compact row, values only: no axis, no numbers, no
 * readout. It is a picture beside the row's number, hidden from screen
 * readers, since the row says the value in words.
 */
export const Sparkline = ({ category, values, state = "default" }: SparklineProps) => {
  const runs = state === "default" ? sparkRuns(values) : [];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={category && categoryTextClass(category)}
      data-state={state}
    >
      {state === "loading" ? (
        <rect
          x={0}
          y={HEIGHT / 2 - 2}
          width={WIDTH}
          height={4}
          rx={2}
          className="fill-chart-track motion-safe:animate-pulse"
        />
      ) : null}
      {runs.map((run, index) =>
        run.length === 1 ? (
          <circle
            key={index}
            cx={run[0]![0]}
            cy={run[0]![1]}
            r={1.5}
            className="fill-current"
          />
        ) : (
          <polyline
            key={index}
            points={run.map(([x, y]) => `${x},${y}`).join(" ")}
            className="stroke-current"
            fill="none"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </svg>
  );
};
