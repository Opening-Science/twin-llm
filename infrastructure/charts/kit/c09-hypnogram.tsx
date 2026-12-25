"use client";

import { useLayoutEffect, useRef, useState } from "react";

import {
  ChartFocusFrame,
  ChartGroup,
  ChartReadout,
  dimmed,
  useChartFocus,
} from "./chart-focus";
import { useRootScale } from "../chart-frame";

import { formatDuration } from "./format";
import {
  hypnogram,
  STAGE_LANES,
  stageExtent,
  stagesUpTo,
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

/** The lane words' column, in px at the default root size; scaled with the root (#1054). */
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
  axis,
  duration = hoursMinutes,
  label,
  defaultFocus,
  compact = false,
  fillHeight = false,
  now,
}: HypnogramProps) => {
  const extent = stageExtent(spans) ?? undefined;
  // A replay time inside the night: draw up to it, on the whole night's axis.
  const cursor = now !== undefined && extent && now < extent[1] ? now : undefined;
  const shown = cursor === undefined ? spans : stagesUpTo(spans, cursor);
  const plotSlot = useRef<HTMLDivElement>(null);
  const [slotHeight, setSlotHeight] = useState(0);
  useLayoutEffect(() => {
    const slot = plotSlot.current;
    if (!slot) return;
    const measure = () => setSlotHeight(slot.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [fillHeight]);

  // Words are rem-sized, so their offsets grow with the root (the booth doubles it).
  const scale = useRootScale();
  const labelColumn = LABELS * scale;
  const height =
    fillHeight && slotHeight > 0 ? slotHeight : (compact ? 136 : 200) * scale;
  const plot = height - 24 * scale;
  const tightLanes = compact && plot / STAGE_LANES.length < 36 * scale;
  // The blocks in time order; their order does not depend on the width.
  const order = hypnogram(shown, { width: 1, height: 1 }, 6, extent).blocks;
  const live = state === "default" && !totals && order.some((b) => b.readout);
  const word = (stage: SleepStage): string =>
    labels?.[stage] ?? (stage === "core" ? coreWord : LANE_WORDS[stage]);
  const focus = useChartFocus({
    count: order.length,
    axis: "both",
    tap: true,
    defaultFocus,
    // Between blocks, the block at that time of night.
    pick: (x, _y, width) => {
      const at = x - labelColumn;
      const blocks = hypnogram(
        shown,
        { width: Math.max(40, width - labelColumn), height: plot },
        6,
        extent,
      ).blocks;
      const index = blocks.findIndex((b) => at >= b.x && at <= b.x + b.width);
      return index < 0 ? null : index;
    },
  });
  const focused = live ? focus.index : null;
  const chart = (
    <ChartSvg height={height}>
      {(width) => {
        const plotWidth = Math.max(40, width - labelColumn);
        const out = hypnogram(
          state === "default" && !totals ? shown : [],
          { width: plotWidth, height: plot },
          6,
          extent,
        );
        const cursorX =
          cursor !== undefined && extent && !totals && state === "default"
            ? Math.max(0, ((cursor - extent[0]) / (extent[1] - extent[0])) * plotWidth)
            : null;
        const widths = totals ? stageTotalWidths(totals, plotWidth) : null;
        const minutesOf = (stage: SleepStage): number =>
          totals ? Math.max(0, totals[stage] ?? 0) : out.minutes[stage];
        return (
          <g data-state={state}>
            {STAGE_LANES.map((stage) => (
              <g key={stage} transform={`translate(0 ${out.laneY[stage]})`}>
                <text
                  y={(tightLanes ? 11 : 14) * scale}
                  className={
                    tightLanes
                      ? "fill-foreground font-sans text-xs"
                      : "fill-foreground font-sans text-sm"
                  }
                >
                  {word(stage)}
                </text>
                {state === "default" ? (
                  <text y={(tightLanes ? 24 : 30) * scale} className={AXIS_TEXT}>
                    {duration(minutesOf(stage))}
                  </text>
                ) : null}
                {state !== "default" ? (
                  <rect
                    x={labelColumn}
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
                    x={labelColumn}
                    y={4}
                    width={Math.max(widths[stage] > 0 ? 4 : 0, widths[stage])}
                    height={out.laneHeight - 8}
                    rx={4}
                    className={STAGE_FILL[stage]}
                  />
                ) : null}
              </g>
            ))}
            <g transform={`translate(${labelColumn} 0)`}>
              <path d={out.steps} className="stroke-muted-foreground" strokeWidth={1} />
              {out.blocks.map((b, i) => (
                <rect
                  key={i}
                  x={b.x}
                  y={b.y + 4}
                  width={b.width}
                  height={b.height - 8}
                  rx={4}
                  className={STAGE_FILL[b.stage]}
                  fillOpacity={dimmed(focused, i)}
                  data-focus-index={live ? i : undefined}
                />
              ))}
              {cursorX !== null ? (
                <line
                  x1={cursorX}
                  x2={cursorX}
                  y1={0}
                  y2={plot}
                  className="stroke-muted-foreground"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                  data-hypnogram-now=""
                />
              ) : null}
            </g>
            {axis && !totals ? (
              <>
                <text x={labelColumn} y={height - 2} className={AXIS_TEXT}>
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
  const frame = live ? (
    <ChartFocusFrame focus={focus} label={label ?? "Sleep stages"}>
      {chart}
    </ChartFocusFrame>
  ) : (
    <ChartGroup label={label ?? "Sleep stages"}>{chart}</ChartGroup>
  );
  if (!fillHeight && !live) return frame;
  return (
    <div
      className={
        fillHeight ? "flex min-h-0 flex-1 flex-col gap-2" : "flex flex-col gap-2"
      }
    >
      {live && (
        <ChartReadout
          id={focus.readoutId}
          text={focused === null ? null : order[focused]?.readout}
        />
      )}
      {fillHeight ? (
        <div ref={plotSlot} className="min-h-[8.5rem] flex-1" data-sleep-plot="">
          {frame}
        </div>
      ) : (
        frame
      )}
    </div>
  );
};
