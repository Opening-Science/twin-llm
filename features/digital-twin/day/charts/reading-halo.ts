import { ORGAN_GROUPS } from "@/packages/anatomy/twin-focus";
import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";
import { staleAfterMin } from "@/packages/query-tools/replay/at-time";
import { isAvailable } from "@/packages/query-tools/replay/items";
import { localDayBounds } from "@/packages/query-tools/replay/local-time";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";

import { type AtlasGlowCue, type ReplayGlowCue } from "../../replay/replay-glow-cues";
import {
  glucoseParticleDensity,
  vitalMetricOf,
  vitalSeriesForChart,
} from "../replay/your-day-vitals";
import { type YourDayChartDefinition } from "./your-day-charts";

const MIN_INTENSITY = 0.25;
const MAX_INTENSITY = 0.9;
/** Readings closer than one step share a cue, so a dense day does not re-target the halo all the time. */
const STEPS = 20;

/** Fixed display scale for the halo, in beats a minute: not a range of what is normal. */
const HEART_SCALE = { from: 40, to: 180 } as const;

/**
 * Where each reading's halo sits. One colour per measure, never per value: a
 * stronger halo is a larger number, not a better or a worse one. The colours
 * are the chart categories' (`chart-3` heart, `chart-2` as glucose's particles),
 * and the pancreas is the replay's illustrative place for glucose.
 */
export const READING_HALO = {
  heart: {
    color: "#D285CB",
    system: VITAL_ANATOMY.heartRate.system,
    groups: VITAL_ANATOMY.heartRate.hraGroups,
  },
  glucose: { color: "#DBB155", system: "metabolic", groups: ORGAN_GROUPS.pancreas },
} as const satisfies Record<string, Omit<AtlasGlowCue, "intensity">>;

/** A reading's halo strength from 0.25 to 0.9, rounded to a step. */
export function readingHaloIntensity(
  kind: keyof typeof READING_HALO,
  value: number,
): number {
  const share =
    kind === "glucose"
      ? glucoseParticleDensity(value)
      : Math.min(
          1,
          Math.max(0, (value - HEART_SCALE.from) / (HEART_SCALE.to - HEART_SCALE.from)),
        );
  return (
    MIN_INTENSITY + (MAX_INTENSITY - MIN_INTENSITY) * (Math.round(share * STEPS) / STEPS)
  );
}

/**
 * A heart-rate or glucose chart's readings as halo intervals (#1006). Each
 * reading holds as long as the replay shows it as current: until the next one,
 * until it is stale, or to the day's end. A missing reading leaves a gap. Any
 * other chart gives none.
 */
export function readingGlowCues(
  chart: YourDayChartDefinition,
  day: ReplayDay,
): readonly ReplayGlowCue[] {
  const series = vitalSeriesForChart(chart, day, day);
  if (!series) return [];
  const kind = series.metric === "heart" ? "heart" : "glucose";
  const { start, end } = localDayBounds(day.day, day.time_zone);
  const readings = [...series.readings].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  );
  const cues: ReplayGlowCue[] = [];
  readings.forEach((reading, index) => {
    if (!isAvailable(reading)) return;
    const at = Date.parse(reading.at);
    const next = readings[index + 1];
    const startMs = Math.max(start.getTime(), at);
    const endMs = Math.min(
      end.getTime(),
      at + staleAfterMin(reading) * 60_000,
      next ? Date.parse(next.at) : Infinity,
    );
    if (startMs >= endMs) return;
    const intensity = readingHaloIntensity(kind, reading.value);
    const last = cues.at(-1);
    if (last?.endMs === startMs && last.intensity === intensity)
      cues[cues.length - 1] = { ...last, endMs };
    else cues.push({ ...READING_HALO[kind], intensity, startMs, endMs });
  });
  return cues;
}

/** A heart-rate or glucose chart with its halo; any other chart as it is. */
export const withReadingHalo = (chart: YourDayChartDefinition): YourDayChartDefinition =>
  !chart.glowCues && vitalMetricOf(chart)
    ? { ...chart, glowCues: ({ day }) => readingGlowCues(chart, day) }
    : chart;
