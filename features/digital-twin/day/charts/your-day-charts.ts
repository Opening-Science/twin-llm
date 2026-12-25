import { type OrganSystem, type SystemId } from "@/packages/anatomy/systems";
import { type Biomarker } from "@/packages/biomarkers/anchor-layer";
import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";
import { MEASURES, type Measure } from "@/packages/personal-data/wearable-measure-codes";
import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";
import { type ActivityInterval } from "@/packages/query-tools/replay/activity-intervals";
import { seriesOf, type SeriesSelector } from "@/packages/query-tools/replay/at-time";
import { isAvailable, type ReplayReading } from "@/packages/query-tools/replay/items";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";
import {
  type ReferenceBand,
  type Unavailable,
} from "@/packages/query-tools/replay/nights";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { type ReplayGlowCue } from "../../replay/replay-glow-cues";
import { type ReplayOrganCue } from "../../replay/replay-organ-cues";
import { BLOOD_GLUCOSE_LOINC, SENSOR_GLUCOSE_LOINC } from "../glucose-codes";
import { type OrganCueContext } from "./organ-effects";
import { vendorMeasureKey } from "./vendor-measures";
import { chartPresentation, unitIdentity } from "./your-day-chart-units";
import { type DayObservation } from "./your-day-observations";
import {
  glucoseParticleSource,
  type ParticleChartSource,
} from "./your-day-particle-sources";

type MeasureKey = keyof typeof MEASURES;
type Identity = Readonly<{
  codeSystem: string | null;
  code: string | null;
  unit: string;
}>;

export const MEASURE_SYSTEMS: Partial<Record<MeasureKey, SystemId>> = {
  heartRate: VITAL_ANATOMY.heartRate.system,
  restingHeartRate: VITAL_ANATOMY.rhr.system,
  hrvSdnn: VITAL_ANATOMY.hrv.system,
  hrvRmssd: VITAL_ANATOMY.hrv.system,
  steps: VITAL_ANATOMY.steps.system,
  stepsPerDay: VITAL_ANATOMY.steps.system,
  oxygenSaturation: VITAL_ANATOMY.spo2.system,
  respiratoryRate: VITAL_ANATOMY.respiration.system,
  sleepDuration: VITAL_ANATOMY.sleep.system,
  lowestSleepHeartRate: VITAL_ANATOMY.heartRate.system,
  workoutHeartRate: VITAL_ANATOMY.heartRate.system,
};

/** The registry measure a reading records: same code (or name, when uncoded) and unit. */
export function measureKeyFor(row: Identity & Readonly<{ label: string }>) {
  const alias = vendorMeasureKey(row.codeSystem, row.code);
  if (alias) {
    return unitIdentity(row.unit) === unitIdentity(MEASURES[alias].unit)
      ? alias
      : undefined;
  }
  return (Object.keys(MEASURES) as MeasureKey[]).find((key) => {
    const measure: Measure = MEASURES[key];
    const sameCode =
      measure.code === null
        ? row.code === null && row.label === measure.display
        : row.codeSystem === measure.codeSystem && row.code === measure.code;
    return sameCode && unitIdentity(row.unit) === unitIdentity(measure.unit);
  });
}

/** The one unblocked Anchor marker with this LOINC code and unit, if exactly one exists. */
export function anchorMarkerFor(markers: readonly Biomarker[], row: Identity) {
  if (row.codeSystem !== LOINC_SYSTEM || !row.code) return undefined;
  const matches = markers.filter(
    (marker) =>
      marker.loincCode === row.code &&
      unitIdentity(marker.unitUcum) === unitIdentity(row.unit) &&
      !marker.blocked,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

const wearable = {
  heart_rate: { measure: MEASURES.heartRate, system: VITAL_ANATOMY.heartRate.system },
  steps: { measure: MEASURES.steps, system: VITAL_ANATOMY.steps.system },
  resting_heart_rate: {
    measure: MEASURES.restingHeartRate,
    system: VITAL_ANATOMY.rhr.system,
  },
  hrv_rmssd: { measure: MEASURES.hrvRmssd, system: VITAL_ANATOMY.hrv.system },
} satisfies Record<
  Exclude<ReplayReading["stream"], "glucose">,
  { measure: Measure; system: SystemId }
>;

export type YourDayChartId =
  | ReplayReading["stream"]
  | "blood_glucose"
  | "sleep"
  | "activity"
  | `observations:${string}`;
/** Last night's stages and score, as one chart the picker adds and removes (#984). */
export const SLEEP_CHART_ID = "sleep" as const;
export type YourDayChartDefinition = Readonly<{
  id: YourDayChartId;
  selector: SeriesSelector | null;
  view: ReturnType<typeof chartPresentation>;
  label: string;
  system: OrganSystem;
  measure: Measure | null;
  sources: readonly string[];
  marker?: Biomarker;
  observations?: readonly DayObservation[];
  particleSource?: ParticleChartSource;
  /** Atlas glow intervals this chart contributes to the replay (#992). */
  glowCues?: (data: YourDayChartData) => readonly ReplayGlowCue[];
  /**
   * Organ effects this chart contributes to the replay (ripple, gauge, sweep,
   * wavefront), worked out from its mapping by `organEffectPlan`. Only picked
   * charts contribute, so removing a chart removes its effects.
   */
  organCues?: (
    data: YourDayChartData,
    context?: OrganCueContext,
  ) => readonly ReplayOrganCue[];
}>;
/** How many charts a day or range opens on; any number can be added after. */
export const DEFAULT_YOUR_DAY_CHARTS = 6;

/**
 * A day's charts: until the person picks, the day's first few; after, their
 * picks this day has. The rest stay picked for the days that have them.
 */
export const dayChartIds = (
  picked: readonly YourDayChartId[] | null,
  available: readonly YourDayChartId[],
): YourDayChartId[] =>
  picked
    ? picked.filter((id) => available.includes(id))
    : available.slice(0, DEFAULT_YOUR_DAY_CHARTS);

/** Discover across the replay span, so a chart stays selected on days with gaps. */
export function discoverYourDayCharts(
  days: readonly ReplayDay[],
): YourDayChartDefinition[] {
  const charts = new Map<
    YourDayChartId,
    Omit<YourDayChartDefinition, "sources"> & {
      sources: Set<string>;
    }
  >();
  for (const day of days) {
    for (const reading of day.readings) {
      if (!isAvailable(reading)) continue;
      const { stream, unit, source } = reading;
      const id =
        stream === "glucose" && reading.specimen === "blood" ? "blood_glucose" : stream;
      const existing = charts.get(id);
      if (existing) {
        existing.sources.add(source.name);
        continue;
      }
      const { measure, system } =
        stream === "glucose"
          ? { measure: null, system: "metabolic" as const }
          : wearable[stream];
      const selector: SeriesSelector =
        stream === "glucose" ? { stream, specimen: reading.specimen } : { stream };
      const label =
        measure?.display ??
        (id === "blood_glucose"
          ? YOUR_DAY_COPY.chart.bloodGlucose
          : YOUR_DAY_COPY.chart.glucose);
      charts.set(id, {
        id,
        selector,
        // Glucose streams carry no code: give the one their specimen means, for the unit rule.
        view: chartPresentation(
          unit,
          label,
          reading.timing,
          stream === "glucose"
            ? id === "blood_glucose"
              ? BLOOD_GLUCOSE_LOINC
              : SENSOR_GLUCOSE_LOINC
            : (measure?.code ?? null),
        ),
        label,
        system,
        measure,
        sources: new Set([source.name]),
        particleSource:
          stream === "glucose" ? glucoseParticleSource(reading.specimen) : undefined,
      });
    }
  }
  return [...charts.values()].map(({ sources, ...chart }) => ({
    ...chart,
    sources: [...sources].sort(),
  }));
}

export function toggleYourDayChart(draft: readonly YourDayChartId[], id: YourDayChartId) {
  if (draft.includes(id)) return draft.filter((chartId) => chartId !== id);
  return [...draft, id];
}

// Replay step buckets are keyed by their start, including on DST days.
export const intervalEndMs = (startMs: number, intervalMin: number): number =>
  startMs + intervalMin * 60_000;

/** Interpolate within a plotted run only, never across a gap. */
export function plottedValueAt(
  segments: readonly (readonly Readonly<{ ms: number; value: number }>[])[],
  ms: number,
): number | null {
  for (const segment of segments) {
    const first = segment[0];
    const last = segment.at(-1);
    if (!first || !last || ms < first.ms || ms > last.ms) continue;

    const index = segment.findIndex((point) => point.ms >= ms);
    const next = segment[index]!;
    if (next.ms === ms) return next.value;
    const previous = segment[index - 1]!;
    return (
      previous.value +
      (next.value - previous.value) * ((ms - previous.ms) / (next.ms - previous.ms))
    );
  }
  return null;
}
export type YourDayChartData = Readonly<{
  day: ReplayDay;
  activity?: readonly ActivityInterval[];
  bands?: Readonly<
    Record<"resting_heart_rate" | "hrv_rmssd", ReferenceBand | Unavailable>
  >;
}>;

/** How many readings a chart has on its day: a series' available points, or the day's observations. */
export const dayPointCount = (
  chart: YourDayChartDefinition,
  data: YourDayChartData | null,
): number => {
  if (!data) return 0;
  if (chart.id === SLEEP_CHART_ID)
    return data.day.events.filter(
      ({ kind, stages }) => kind === "sleep" && stages?.length,
    ).length;
  return chart.selector
    ? seriesOf(data.day, chart.selector).filter(isAvailable).length
    : (chart.observations ?? []).filter(({ day }) => day === data.day.day).length;
};
