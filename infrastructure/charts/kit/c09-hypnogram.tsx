"use client";

import {
  ChartFocusFrame,
  ChartGroup,
  ChartReadout,
  dimmed,
  useChartFocus,
} from "./chart-focus";
import { formatDuration } from "./format";
import {
  hypnogram,
  STAGE_LANES,
  stageTotalWidths,
  type SleepStage,
} from "./kit-geometry";
import { AXIS_TEXT, ChartSvg, EMPTY_STROKE, LOADING_FILL } from "./kit-parts";
import type { HypnogramProps } from "./types";

const LANE_WORDS: Readonly<Record<SleepStage, string>> = {
  awake: "Awake",
  rem: "REM",
  core: "Core",
  deep: "Deep",
};

/** Written out so Tailwind finds every class. */
const STAGE_FILL: Readonly<Record<SleepStage, string>> = {
  awake: "fill-stage-awake",
  rem: "fill-stage-rem",
  core: "fill-stage-core",
  deep: "fill-stage-deep",
};

/** A stage's length, the kit's way ("7 hr 4 min"); a negative total counts as none. */
export const hoursMinutes = (minutes: number): string =>
  formatDuration(Math.max(0, minutes));

const HEIGHT = 200;
const PLOT = 176;
const LABELS = 84;

/**
 * C09: four lanes, each with its word and its total under it, and the
 * night's stages as blocks joined by steps. The stage never depends on
 * colour alone: every lane is labelled. With readouts, a click or tap pins
 * a block (again to clear), hover previews the block at that time, and the
 * arrow keys step through the night; the readout names the focused block.
 *
 * With `totals` instead of spans (a source that reports stage totals only),
 * each lane shows one bar, the longest stage at full width, and no times.
 */
export const Hypnogram = ({
  state = "default",
  spans = [],
  totals,
  coreWord = "Core",
  labels,
  stageColors,
  connectStages = true,
  compact = false,
  replay,
  axis,
  duration = hoursMinutes,
  label,
  defaultFocus,
}: HypnogramProps) => {
  const height = compact ? 144 : HEIGHT;
  const plotHeight = compact ? 126 : PLOT;
  const laneGap = compact ? 4 : 6;
  const inset = compact ? 3 : 4;
  const domain = replay?.domain;
  // The blocks in time order; their order does not depend on the width.
  const order = hypnogram(spans, { width: 1, height: 1 }).blocks;
  const onSeek = replay?.onSeek;
  const live =
    state === "default" &&
    !totals &&
    (order.some((b) => b.readout) || (!!onSeek && order.length > 0));
  const word = (stage: SleepStage): string =>
    labels?.[stage] ?? (stage === "core" ? coreWord : LANE_WORDS[stage]);
  const focus = useChartFocus({
    count: order.length,
    axis: "both",
    tap: true,
    defaultFocus,
    onActivate: onSeek
      ? (index) => {
          const block = order[index];
          if (block) onSeek(block.start);
        }
      : undefined,
    // Between blocks, the block at that time of night.
    pick: (x, _y, width) => {
      const at = x - LABELS;
      const blocks = hypnogram(
        spans,
        { width: Math.max(40, width - LABELS), height: plotHeight },
        laneGap,
        domain,
      ).blocks;
      const index = blocks.findIndex((b) => at >= b.x && at <= b.x + b.width);
      return index < 0 ? null : index;
    },
  });
  const focused = live ? focus.index : null;
  const cursorTime =
    replay && replay.cursor >= replay.domain[0] && replay.cursor < replay.domain[1]
      ? replay.cursor
      : null;
  const focusedReadout = focused === null ? null : order[focused]?.readout;
  const cursorReadout =
    cursorTime === null
      ? null
      : order.find(({ start, end }) => start <= cursorTime && cursorTime < end)?.readout;
  const chart = (
    <ChartSvg height={height}>
      {(width) => {
        const plotWidth = Math.max(40, width - LABELS);
        const out = hypnogram(
          state === "default" && !totals ? spans : [],
          { width: plotWidth, height: plotHeight },
          laneGap,
          domain,
        );
        const cursorX =
          state === "default" &&
          !totals &&
          out.blocks.length &&
          replay &&
          cursorTime !== null
            ? ((cursorTime - replay.domain[0]) / (replay.domain[1] - replay.domain[0])) *
              plotWidth
            : null;
        const widths = totals ? stageTotalWidths(totals, plotWidth) : null;
        const minutesOf = (stage: SleepStage): number =>
          totals ? Math.max(0, totals[stage] ?? 0) : out.minutes[stage];
        return (
          <g data-state={state}>
            {STAGE_LANES.map((stage) => (
              <g key={stage} transform={`translate(0 ${out.laneY[stage]})`}>
                <text
                  y={compact ? 11 : 14}
                  className={
                    compact
                      ? "fill-foreground font-sans text-xs"
                      : "fill-foreground font-sans text-sm"
                  }
                >
                  {word(stage)}
                </text>
                {state === "default" ? (
                  <text
                    y={compact ? 23 : 30}
                    className={
                      compact
                        ? "fill-muted-foreground font-mono text-[10px] tabular-nums"
                        : AXIS_TEXT
                    }
                  >
                    {duration(minutesOf(stage))}
                  </text>
                ) : null}
                {state !== "default" ? (
                  <rect
                    x={LABELS}
                    y={2}
                    width={plotWidth}
                    height={out.laneHeight - 4}
                    rx={(out.laneHeight - 4) / 2}
                    className={state === "loading" ? LOADING_FILL : EMPTY_STROKE}
                    strokeDasharray={state === "empty" ? "2 6" : undefined}
                  />
                ) : null}
                {state === "default" && widths ? (
                  <rect
                    x={LABELS}
                    y={inset}
                    width={Math.max(widths[stage] > 0 ? 4 : 0, widths[stage])}
                    height={out.laneHeight - inset * 2}
                    rx={inset}
                    className={STAGE_FILL[stage]}
                    style={{ fill: stageColors?.[stage] }}
                  />
                ) : null}
              </g>
            ))}
            <g
              transform={`translate(${LABELS} 0)`}
              className={onSeek && live ? "[&>rect]:cursor-pointer" : undefined}
            >
              {connectStages && out.steps && (
                <path d={out.steps} className="stroke-muted-foreground" strokeWidth={1} />
              )}
              {out.blocks.map((b, i) => (
                <rect
                  key={i}
                  x={b.x}
                  y={b.y + inset}
                  width={b.width}
                  height={b.height - inset * 2}
                  rx={inset}
                  className={STAGE_FILL[b.stage]}
                  style={{ fill: stageColors?.[b.stage] }}
                  fillOpacity={dimmed(focused, i)}
                  data-focus-index={live ? i : undefined}
                />
              ))}
              {cursorX !== null && (
                <line
                  data-replay-cursor=""
                  x1={cursorX}
                  x2={cursorX}
                  y1={0}
                  y2={plotHeight}
                  className="stroke-foreground pointer-events-none"
                  strokeWidth={1.5}
                />
              )}
            </g>
            {axis && !totals ? (
              <>
                <text x={LABELS} y={height - 2} className={AXIS_TEXT}>
                  {axis[0]}
                </text>
                <text x={width} y={height - 2} textAnchor="end" className={AXIS_TEXT}>
                  {axis[1]}
                </text>
              </>
            ) : null}
          </g>
        );
      }}
    </ChartSvg>
  );
  if (!live) return <ChartGroup label={label ?? "Sleep stages"}>{chart}</ChartGroup>;
  return (
    <div className="flex flex-col gap-2">
      <ChartReadout
        id={replay ? `${focus.readoutId}-cursor` : focus.readoutId}
        text={replay ? cursorReadout : focusedReadout}
      />
      {replay && (
        <div className="sr-only">
          <ChartReadout id={focus.readoutId} text={focusedReadout} />
        </div>
      )}
      <ChartFocusFrame focus={focus} label={label ?? "Sleep stages"}>
        {chart}
      </ChartFocusFrame>
    </div>
  );
};
