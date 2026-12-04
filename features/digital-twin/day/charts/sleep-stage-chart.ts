import { type AtlasGlowCue } from "../../replay/replay-glow-cues";
import { chartPresentation } from "./your-day-chart-units";
import { type YourDayChartDefinition } from "./your-day-charts";

export const SLEEP_STAGE_CHART_ID = "sleep" as const;
export const SLEEP_STAGE_DETAILS = {
  light: {
    label: "Light sleep",
    marker: "#728EC7",
    glow: { color: "#728EC7", intensity: 0.4 },
  },
  deep: {
    label: "Deep sleep",
    marker: "#3550E0",
    glow: { color: "#3550E0", intensity: 0.9 },
  },
  awake: { label: "Awake", marker: "#78716c", glow: null },
  rem: {
    label: "REM sleep",
    marker: "#C49BFF",
    glow: { color: "#C49BFF", intensity: 0.9, system: "nervous" },
  },
} as const satisfies Record<
  ReplaySleepStage["stage"],
  { label: string; marker: string; glow: AtlasGlowCue | null }
>;

export type SleepStageInterval = Readonly<{
  stage: keyof typeof SLEEP_STAGE_DETAILS;
  startMs: number;
  endMs: number;
}>;

export type SleepPeriod = Readonly<{
  id: string;
  startMs: number;
  endMs: number;
  stages: readonly SleepStageInterval[];
}>;

export function sleepPeriodsForDay(day: ReplayDay): readonly SleepPeriod[] {
  const { start, end } = localDayBounds(day.day, day.time_zone);
  return day.events
    .flatMap(({ id, from, to, sleep_stages }) => {
      if (!sleep_stages?.length) return [];
      const startMs = Math.max(start.getTime(), Date.parse(from));
      const endMs = Math.min(end.getTime(), Date.parse(to));
      const stages = sleep_stages.flatMap(({ stage, from, to }) => {
        const fromMs = Math.max(startMs, Date.parse(from));
        const toMs = Math.min(endMs, Date.parse(to));
        return fromMs < toMs ? [{ stage, startMs: fromMs, endMs: toMs }] : [];
      });
      return stages.length ? [{ id, startMs, endMs, stages }] : [];
    })
    .sort((a, b) => a.startMs - b.startMs);
}

export function sleepStagesForDay(day: ReplayDay): readonly SleepStageInterval[] {
  return sleepPeriodsForDay(day)
    .flatMap(({ stages }) => stages)
    .sort((a, b) => a.startMs - b.startMs);
}
export const sleepStageChart = (sources: readonly string[]) =>
  ({
    id: SLEEP_STAGE_CHART_ID,
    selector: null,
    label: "Sleep",
    view: chartPresentation("min", "Sleep", "interval"),
    system: "nervous",
    measure: null,
    sources,
    glowCues: ({ day }) =>
      sleepStagesForDay(day).flatMap(({ stage, startMs, endMs }) => {
        const { glow } = SLEEP_STAGE_DETAILS[stage];
        return glow ? [{ ...glow, startMs, endMs }] : [];
      }),
  }) as const satisfies YourDayChartDefinition;
import { type ReplaySleepStage } from "@/packages/query-tools/replay/items";
import { localDayBounds } from "@/packages/query-tools/replay/local-time";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";
