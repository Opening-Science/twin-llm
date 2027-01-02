import { BRAIN_GROUPS } from "@/packages/anatomy/twin-focus";
import { type Biomarker } from "@/packages/biomarkers/anchor-layer";
import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";
import { MEASURES, type Measure } from "@/packages/personal-data/wearable-measure-codes";
import { type ActivityInterval } from "@/packages/query-tools/replay/activity-intervals";
import { type SLEEP_STAGES } from "@/packages/query-tools/replay/items";
import { localDayBounds } from "@/packages/query-tools/replay/local-time";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";

import { SYSTEM_LABEL } from "../../anatomy/anatomy-copy";
import { VITAL_LABEL } from "../../biomarkers/biomarker-copy";
import { type AtlasGlowCue, type ReplayGlowCue } from "../../replay/replay-glow-cues";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { chartPresentation, chartUnitFor } from "./your-day-chart-units";
import { ACTIVITY_CHART_ID, activityChart } from "./activity-chart";
import { withReadingHalo } from "./reading-halo";
import { type DayObservation, observationCharts } from "./your-day-observations";
import {
  anchorMarkerFor,
  discoverYourDayCharts,
  MEASURE_SYSTEMS,
  SLEEP_CHART_ID,
  type YourDayChartDefinition,
  type YourDayChartId,
} from "./your-day-charts";

const PICKER = YOUR_DAY_COPY.chartPicker;

export type PickerEntry = Readonly<{
  id: string;
  chartId: YourDayChartId | null;
  label: string;
  unit: string | null;
  category: string;
  provider: string;
  description: string;
  search: string;
  unavailableReason?: string;
}>;

const anchorId = (marker: Biomarker) => `anchor:${marker.id}`;
const anchorSearch = (marker: Biomarker) =>
  `${marker.nameDe} ${marker.loincCode} ${marker.id} ${marker.unitUcum}`;

const sleepSourcesOf = (days: readonly ReplayDay[], staged: boolean) =>
  [
    ...new Set(
      days.flatMap(({ events }) =>
        events
          .filter(({ kind, stages }) => kind === "sleep" && (!staged || stages?.length))
          .map(({ source }) => source.name),
      ),
    ),
  ].sort();

/**
 * How each sleep stage lights the atlas during replay (#992); awake stays dark.
 * REM lights the brain: on HRA the nervous system runs down the spinal cord,
 * which would pull the halo off the head.
 */
export const SLEEP_GLOW = {
  core: { color: "#728EC7", intensity: 0.4 },
  deep: { color: "#3550E0", intensity: 0.9 },
  rem: { color: "#C49BFF", intensity: 0.9, system: "nervous", groups: BRAIN_GROUPS },
  awake: null,
} as const satisfies Record<(typeof SLEEP_STAGES)[number], AtlasGlowCue | null>;

/** The day's staged sleep as glow intervals, clipped to the local day. */
export const sleepGlowCues = (day: ReplayDay): readonly ReplayGlowCue[] => {
  const { start, end } = localDayBounds(day.day, day.time_zone);
  return day.events.flatMap(({ kind, stages }) =>
    kind === "sleep" && stages
      ? stages.flatMap(({ stage, from, to }) => {
          const glow = SLEEP_GLOW[stage];
          const startMs = Math.max(start.getTime(), Date.parse(from));
          const endMs = Math.min(end.getTime(), Date.parse(to));
          return glow && startMs < endMs ? [{ ...glow, startMs, endMs }] : [];
        })
      : [],
  );
};

/** Last night's stages and score as one chart; kit cards draw it (#984). */
const sleepChart = (sources: readonly string[]): YourDayChartDefinition => ({
  id: SLEEP_CHART_ID,
  selector: null,
  view: chartPresentation("min", VITAL_LABEL.sleep, "interval"),
  label: VITAL_LABEL.sleep,
  system: VITAL_ANATOMY.sleep.system,
  measure: null,
  sources,
  glowCues: ({ day }) => sleepGlowCues(day),
});

export function buildPickerCatalog(
  days: readonly ReplayDay[],
  markers: readonly Biomarker[] = listBiomarkers(),
  observations: readonly DayObservation[] = [],
  /**
   * Offer last night's sleep as a chart (only the kit cards can draw it), and
   * the day's timed activity levels as one.
   */
  options: Readonly<{
    sleepChart?: boolean;
    activity?: readonly ActivityInterval[];
  }> = {},
) {
  const stagedSources = options.sleepChart ? sleepSourcesOf(days, true) : [];
  const activitySources = [
    ...new Set((options.activity ?? []).map(({ source }) => source)),
  ].sort();
  const charts: YourDayChartDefinition[] = [
    ...(stagedSources.length ? [sleepChart(stagedSources)] : []),
    ...discoverYourDayCharts(days),
    ...observationCharts(observations, markers),
    ...(activitySources.length ? [activityChart(activitySources)] : []),
  ].map(withReadingHalo);
  const chartsByMeasure = new Map<Measure, YourDayChartDefinition[]>();
  for (const chart of charts) {
    if (chart.measure)
      chartsByMeasure.set(chart.measure, [
        ...(chartsByMeasure.get(chart.measure) ?? []),
        chart,
      ]);
  }
  const matched = new Set<string>();
  const wearableEntries: PickerEntry[] = [];
  for (const key of Object.keys(MEASURES) as (keyof typeof MEASURES)[]) {
    const measure: Measure = MEASURES[key];
    const marker = anchorMarkerFor(markers, measure);
    if (marker) matched.add(marker.id);
    const shared = {
      label: measure.display,
      category: SYSTEM_LABEL[marker?.systemId ?? MEASURE_SYSTEMS[key] ?? "unassigned"],
      search: `${measure.code ?? ""} ${measure.unit} ${marker ? anchorSearch(marker) : ""}`,
    };
    const measureCharts = chartsByMeasure.get(measure) ?? [];
    if (measureCharts.length === 0) {
      wearableEntries.push({
        ...shared,
        id: marker ? anchorId(marker) : `wearable:${key}`,
        chartId: null,
        unit: chartUnitFor(measure.unit, measure.display, measure.code).label,
        provider: PICKER.wearableProvider,
        description: marker?.loincDisplay ?? PICKER.wearableMeasure,
      });
    }
    // One entry per source, so differing values from two devices stay visible.
    measureCharts.forEach((chart, index) =>
      wearableEntries.push({
        ...shared,
        id: marker && index === 0 ? anchorId(marker) : chart.id,
        chartId: chart.id,
        unit: chart.view.label,
        provider: chart.sources.join(", "),
        description: marker?.loincDisplay ?? PICKER.replaySeries,
      }),
    );
  }

  const entryByChart = new Map(
    wearableEntries.flatMap((entry) => (entry.chartId ? [[entry.chartId, entry]] : [])),
  );
  const replayOnlyEntry = (chart: YourDayChartDefinition): PickerEntry => ({
    id: chart.id,
    chartId: chart.id,
    label: chart.label,
    unit: chart.id === SLEEP_CHART_ID ? null : chart.view.label,
    category: SYSTEM_LABEL[chart.system],
    provider: chart.sources.join(", "),
    description:
      chart.id === SLEEP_CHART_ID
        ? PICKER.sleepStages
        : chart.id === ACTIVITY_CHART_ID
          ? PICKER.activityLevels
          : chart.selector?.stream === "glucose" && chart.selector.specimen === "sensor"
            ? PICKER.sensorGlucose
            : PICKER.replaySeries,
    search: chart.marker
      ? anchorSearch(chart.marker)
      : (chart.observations?.[0]?.code ?? ""),
  });
  const entries = charts.map(
    (chart) => entryByChart.get(chart.id) ?? replayOnlyEntry(chart),
  );
  for (const chart of charts) if (chart.marker) matched.add(chart.marker.id);

  const sleepSources = sleepSourcesOf(days, false);
  if (stagedSources.length === 0 && sleepSources.length > 0) {
    entries.push({
      id: "sleep",
      chartId: null,
      label: VITAL_LABEL.sleep,
      unit: null,
      category: SYSTEM_LABEL[VITAL_ANATOMY.sleep.system],
      provider: sleepSources.join(", "),
      description: PICKER.sleepIntervals,
      search: "timeline",
      unavailableReason: PICKER.sleepOnTimeline,
    });
  }

  const labs = markers
    .filter(({ id }) => !matched.has(id))
    .map((marker): PickerEntry => ({
      id: anchorId(marker),
      chartId: null,
      label: marker.loincDisplay.split(" [")[0]!.trim() || marker.nameDe,
      unit: chartUnitFor(marker.unitUcum, marker.loincDisplay, marker.loincCode).label,
      category: SYSTEM_LABEL[marker.systemId],
      provider: PICKER.labProvider,
      description: marker.loincDisplay,
      search: anchorSearch(marker),
    }));
  const catalogOnly = [
    ...labs,
    ...wearableEntries.filter(({ chartId }) => chartId === null),
  ];
  entries.push(...catalogOnly.sort((a, b) => a.label.localeCompare(b.label, "en")));
  const categories = [...new Set(entries.map(({ category }) => category))].sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  return { entries, categories, charts };
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function filterPickerCatalog(
  entries: readonly PickerEntry[],
  query: string,
  category: string,
) {
  const words = normalize(query).trim().split(/\s+/);
  return entries.filter((entry) => {
    if (category && entry.category !== category) return false;
    const text = normalize(
      `${entry.label} ${entry.provider} ${entry.description} ${entry.unit ?? ""} ${entry.search}`,
    );
    return words.every((word) => text.includes(word));
  });
}

export function paginatePickerCatalog(results: readonly PickerEntry[], page: number) {
  const pageSize = 9;
  const pageCount = Math.ceil(results.length / pageSize);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, results.length);
  const windowSize = Math.min(3, pageCount);
  const windowStart = Math.max(0, Math.min(page - 1, pageCount - windowSize));

  return {
    entries: results.slice(start, end),
    firstResult: results.length === 0 ? 0 : start + 1,
    lastResult: end,
    pageCount,
    visiblePages: Array.from({ length: windowSize }, (_, index) => windowStart + index),
  };
}
