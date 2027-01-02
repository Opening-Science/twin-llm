import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";
import { activityIntervals } from "@/packages/query-tools/replay/activity-intervals";
import { seriesOf } from "@/packages/query-tools/replay/at-time";
import { demoActivityObservations } from "@/packages/query-tools/replay/demo-days";
import { isAvailable } from "@/packages/query-tools/replay/items";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";

import { VITAL_LABEL } from "../../biomarkers/biomarker-copy";
import {
  discoverYourDayCharts,
  SLEEP_CHART_ID,
  type YourDayChartId,
} from "../charts/your-day-charts";
import { observationCharts } from "../charts/your-day-observations";
import { activityRangeMetric } from "../range/activity-range";
import { type RangeAggregation, type RangeMetric } from "../range/range-metrics";
import { organsForChart } from "../your-day-organs";
import { demoObservations } from "./your-day-replay-demo";
import { yourDayCategory } from "../charts/your-day-category";

/**
 * The demo person's measures over a range (#866), one number per day, worked
 * out on the server from the whole record, so a range's cards need no day's
 * readings in the browser. Steps add up, a night's resting heart rate and HRV
 * are that night's reading, a lab is that morning's result, the rest are the
 * day's average. Each chart keeps the id it has on a single day, so a lab
 * picked here drives the same particles as on a single day.
 */

const aggregationOf = (stream: string): RangeAggregation =>
  stream === "steps"
    ? "sum"
    : stream === "resting_heart_rate" || stream === "hrv_rmssd"
      ? "last"
      : "mean";

const combine = (values: readonly number[], how: RangeAggregation): number =>
  how === "sum"
    ? values.reduce((sum, value) => sum + value, 0)
    : how === "last"
      ? values.at(-1)!
      : values.reduce((sum, value) => sum + value, 0) / values.length;

export const demoRangeMetrics = (
  history: readonly ReplayDay[],
  days: readonly string[],
  /** Each day's sleep score, from the day cards. */
  scores: readonly (number | null)[],
): readonly RangeMetric[] => {
  const byDay = new Map(
    history.filter(({ day }) => days.includes(day)).map((day) => [day.day, day]),
  );
  const charts = discoverYourDayCharts([...byDay.values()]);
  const sleepSources = [
    ...new Set(
      [...byDay.values()].flatMap(({ events }) =>
        events.filter(({ kind }) => kind === "sleep").map(({ source }) => source.name),
      ),
    ),
  ].sort();
  const sleep: RangeMetric[] = scores.some((score) => score !== null)
    ? [
        {
          id: SLEEP_CHART_ID,
          label: VITAL_LABEL.sleep,
          unit: "",
          source: sleepSources.join(", "),
          aggregation: "last",
          provenance: "derived",
          system: VITAL_ANATOMY.sleep.system,
          values: scores,
          organs: organsForChart({ id: SLEEP_CHART_ID, selector: null, measure: null }),
        },
      ]
    : [];
  // Every lab with a result, and the wearable's SpO2 spot checks, as a single
  // day offers them in its picker.
  const labs = observationCharts([...byDay.values()].flatMap(demoObservations)).map(
    (chart): RangeMetric => ({
      id: chart.id,
      label: chart.label,
      unit: chart.view.label,
      source: chart.sources.join(", "),
      aggregation: "last",
      provenance: "measured",
      system: chart.system,
      values: days.map(
        (day) =>
          (chart.observations ?? []).findLast((row) => row.day === day)?.value ?? null,
      ),
      // The sample's time, so a bar moves the replay to it.
      times: days.map(
        (day) =>
          (chart.observations ?? []).findLast((row) => row.day === day)?.at ?? null,
      ),
      organs: organsForChart(chart),
      category: yourDayCategory(chart),
    }),
  );
  const activity = activityRangeMetric(days, (one) => {
    const replay = byDay.get(one);
    return replay
      ? activityIntervals(demoActivityObservations(replay), replay.day, replay.time_zone)
      : [];
  });
  return [
    ...sleep,
    ...labs,
    ...charts.flatMap((chart): RangeMetric[] => {
      const selector = chart.selector;
      if (!selector) return [];
      const aggregation = aggregationOf(selector.stream);
      const first = [...byDay.values()]
        .flatMap((day) => seriesOf(day, selector))
        .find(isAvailable);
      return [
        {
          id: chart.id,
          label: chart.label,
          unit: chart.view.label,
          category: yourDayCategory(chart),
          source: chart.sources.join(", "),
          aggregation,
          provenance: first?.provenance ?? "measured",
          system: chart.system,
          values: days.map((day) => {
            const replay = byDay.get(day);
            const values = replay
              ? seriesOf(replay, selector)
                  .filter(isAvailable)
                  .map(({ value }) => value)
              : [];
            return values.length === 0
              ? null
              : combine(values, aggregation) * chart.view.scale;
          }),
          // A night's reading is one moment; a total or an average is not.
          ...(aggregation === "last" && {
            times: days.map((day) => {
              const replay = byDay.get(day);
              return replay
                ? (seriesOf(replay, selector).filter(isAvailable).at(-1)?.at ?? null)
                : null;
            }),
          }),
          organs: organsForChart(chart),
        },
      ];
    }),
    ...(activity ? [activity] : []),
  ];
};

/**
 * The demo range's first cards: sleep, resting heart rate and steps, and the
 * three measures that drive the body's particles, glucose, LDL and CRP.
 */
export const demoRangeDefaults = (
  metrics: readonly RangeMetric[],
): readonly YourDayChartId[] => {
  const lab = (code: string) =>
    metrics.find(({ id }) => id.startsWith("observations:") && id.includes(`"${code}"`))
      ?.id;
  return [
    SLEEP_CHART_ID,
    "resting_heart_rate",
    "steps",
    "glucose",
    lab("2089-1"),
    lab("1988-5"),
  ].filter((id): id is YourDayChartId => id !== undefined);
};
