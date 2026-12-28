"use client";

import { useId } from "react";

import { CARD_TWO_COLUMNS } from "./card-steps";
import {
  ChartFocusFrame,
  ChartGroup,
  ChartReadout,
  dimmed,
  useChartFocus,
} from "./chart-focus";
import { barsWithLine, slotIndex } from "./kit-geometry";
import {
  AXIS_TEXT,
  ChartSvg,
  EMPTY_STROKE,
  Hero,
  HeroSkeleton,
  LOADING_FILL,
  toneClass,
} from "./kit-parts";
import type { ConsistencyProps } from "./types";

const HEIGHT = 120;
const PLOT = 96;

/**
 * C13: the usual value and the last value as heroes, then a bar per day in
 * grey with the last one in the category colour, and the usual value as a line.
 * With readouts, the night under the pointer or the keys stays full, the
 * others step back, and the readout names it. `floor` starts the bars above
 * zero, so a bedtime shift reads; `usual` draws the usual range as a band.
 */
export const Consistency = ({
  category,
  state = "default",
  values,
  target,
  reference,
  last,
  axis,
  readouts,
  label,
  defaultFocus,
  floor,
  usual,
  highlight,
  stacks,
  onPick,
}: ConsistencyProps) => {
  const clipId = useId();
  const slots = values.length || 14;
  const live = state === "default" && (readouts?.some(Boolean) ?? false);
  const focus = useChartFocus({
    count: values.length,
    pick: (x, _y, width) => slotIndex(x, width, values.length),
    defaultFocus,
    // Not pinned: the owner moves `highlight` to the chosen bar.
    onPick,
  });
  const focused = live ? focus.index : null;
  // A usual band is named on a line of its own above the plot, clear of the bars.
  const key = state === "default" && usual ? 18 : 0;
  const chart = (
    <ChartSvg height={HEIGHT + key}>
      {(width) => {
        const shape =
          state === "default"
            ? values
            : Array.from({ length: slots }, (_, i) =>
                state === "empty" ? 1 : 0.5 + (i % 3) * 0.2,
              );
        const out = barsWithLine(
          shape,
          state === "default" ? target : null,
          { width, height: PLOT },
          14,
          4,
          state === "default" ? { floor, band: usual } : {},
        );
        const lastIndex = highlight ?? out.bars.findLastIndex((b) => b !== null);
        return (
          <>
            {out.band ? (
              <g aria-hidden="true">
                <rect
                  x={0}
                  y={2}
                  width={12}
                  height={8}
                  rx={2}
                  className="fill-chart-reference"
                  fillOpacity={0.35}
                />
                <text x={18} y={10} className={AXIS_TEXT}>
                  {usual?.label ?? "Usual"}
                </text>
              </g>
            ) : null}
            <g transform={`translate(0 ${key})`}>
              {out.band ? (
                <>
                  {/* The usual range behind the bars, named above so it is never colour alone. */}
                  <rect
                    x={0}
                    y={out.band.top}
                    width={width}
                    height={Math.max(2, out.band.bottom - out.band.top)}
                    rx={4}
                    className="fill-chart-reference"
                    fillOpacity={0.18}
                  />
                </>
              ) : null}
              {out.bars.map((bar, i) => {
                if (!bar) return null;
                const total = values[i] ?? 0;
                if (state === "default" && stacks?.length && total > 0) {
                  // Each part's share of the bar, bottom first, inside the bar's rounded shape.
                  let bottom = bar.y + bar.height;
                  const strength = i === lastIndex ? 1 : 0.5;
                  return (
                    <g
                      key={i}
                      className="kit-grow"
                      clipPath={`url(#${clipId}-${i})`}
                      fillOpacity={strength * (dimmed(focused, i) ?? 1)}
                    >
                      <clipPath id={`${clipId}-${i}`}>
                        <rect {...bar} rx={bar.width / 2} />
                      </clipPath>
                      {stacks.map(({ color, values: part }, j) => {
                        const height = (bar.height * (part[i] ?? 0)) / total;
                        bottom -= height;
                        return height > 0 ? (
                          <rect
                            key={j}
                            x={bar.x}
                            y={bottom}
                            width={bar.width}
                            height={height}
                            fill={color}
                          />
                        ) : null;
                      })}
                    </g>
                  );
                }
                return (
                  <rect
                    key={i}
                    {...bar}
                    rx={bar.width / 2}
                    className={
                      state === "loading"
                        ? LOADING_FILL
                        : state === "empty"
                          ? EMPTY_STROKE
                          : i === lastIndex
                            ? `kit-grow fill-current ${toneClass(category, false)}`
                            : "kit-grow fill-chart-reference"
                    }
                    fillOpacity={dimmed(focused, i)}
                    strokeWidth={state === "empty" ? 1.5 : undefined}
                  />
                );
              })}
              {out.lineY !== null ? (
                <line
                  x1={0}
                  x2={width}
                  y1={out.lineY}
                  y2={out.lineY}
                  className={`stroke-current ${toneClass(category, false)}`}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                />
              ) : null}
            </g>
            {axis ? (
              <>
                <text x={0} y={HEIGHT + key - 2} className={AXIS_TEXT}>
                  {axis[0]}
                </text>
                <text
                  x={width}
                  y={HEIGHT + key - 2}
                  textAnchor="end"
                  className={AXIS_TEXT}
                >
                  {axis[1]}
                </text>
              </>
            ) : null}
          </>
        );
      }}
    </ChartSvg>
  );
  const name = label ?? reference.label;
  return (
    // A picture is named here; an interactive chart by its focus frame.
    <ChartGroup
      label={live ? undefined : name}
      className="flex flex-col gap-3"
      data-state={state}
    >
      <div className={`${CARD_TWO_COLUMNS} gap-4`}>
        {state === "loading" ? (
          <>
            <HeroSkeleton />
            <HeroSkeleton />
          </>
        ) : (
          <>
            <Hero pair hero={reference} category={category} reference />
            <Hero pair hero={last} missing={state === "empty"} category={category} />
          </>
        )}
      </div>
      {live ? (
        <>
          <ChartReadout
            id={focus.readoutId}
            text={focused === null ? null : readouts?.[focused]}
          />
          <ChartFocusFrame focus={focus} label={name} pickable={onPick !== undefined}>
            {chart}
          </ChartFocusFrame>
        </>
      ) : (
        chart
      )}
    </ChartGroup>
  );
};
