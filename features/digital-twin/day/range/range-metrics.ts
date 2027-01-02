import { type Category } from "@/infrastructure/charts/category-token";
import { type ReactNode } from "react";

import { type OrganSystem } from "@/packages/anatomy/systems";

import { SYSTEM_LABEL } from "../../anatomy/anatomy-copy";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import {
  DEFAULT_YOUR_DAY_CHARTS,
  type YourDayChartDefinition,
  type YourDayChartId,
} from "../charts/your-day-charts";
import { observationMeasure } from "../charts/your-day-observations";
import {
  type buildPickerCatalog,
  type PickerEntry,
} from "../charts/your-day-picker-catalog";

/**
 * A measure across a range in Your Day (#866): one number per day, for the
 * demo and for the person's own readings alike. The range's cards draw these,
 * and the same "Add biomarkers" picker as a single day adds and removes them.
 */

export type RangeAggregation = "sum" | "mean" | "last";
/** Where a measure's numbers come from, as the info button on its card says. */
export type RangeProvenance = "measured" | "derived" | "entered" | "imported";

export type RangeMetric = Readonly<{
  /** The same id a single day's chart has, where there is one, so a pick carries over. */
  id: YourDayChartId;
  label: string;
  unit: string;
  source: string;
  aggregation: RangeAggregation;
  provenance: RangeProvenance;
  system: OrganSystem;
  /** One value per day of the range, oldest first; null is a day without a reading. */
  values: readonly (number | null)[];
  /** For a person's own measure, `observationMeasure`: finds its single-day charts when the ids differ. */
  measure?: string;
  /** Its colour category, the same as its single-day chart's (`readingCategory`). */
  category?: Category;
  /** Parts that add up to `values`, stacked bottom first within each day's bar (Activity's levels). */
  parts?: readonly RangeMetricPart[];
  /** The atlas groups the measure maps to, as a single day's chart would (`your-day-organs.ts`). */
  organs?: readonly string[];
  /**
   * When each day's value was taken (a UTC instant), where it is one reading:
   * a lab's sample, a night's resting heart rate. A total or an average has none.
   */
  times?: readonly (string | null)[];
}>;

/** Moves the replay to a day: to `at`, the time of the day's reading, when there is one. */
export type PickDay = (day: string, at?: string) => void;

export type RangeMetricPart = Readonly<{
  label: string;
  color: string;
  values: readonly (number | null)[];
}>;

/** Which of a range's cards Your Day shows, and what each card's header offers. */
export type RangeCardsView = Readonly<{
  chartIds: readonly YourDayChartId[];
  /** False while an organ is selected: the cards are the organ's, not the picks. */
  removable: boolean;
  /** An extra header action for a card, such as Show anatomy. */
  cardAction?: (metric: RangeMetric) => ReactNode;
  /** Said in place of the cards when none are shown. */
  emptyText?: string;
}>;

export type PickerCatalog = ReturnType<typeof buildPickerCatalog>;

/** A picker entry for one of the range's measures. */
const metricEntry = (metric: RangeMetric): PickerEntry => ({
  id: metric.id,
  chartId: metric.id,
  label: metric.label,
  unit: metric.unit || null,
  category: SYSTEM_LABEL[metric.system],
  provider: metric.source,
  description: YOUR_DAY_COPY.range.aggregation[metric.aggregation],
  search: `${metric.label} ${metric.unit}`,
});

/**
 * A range's "Add biomarkers": the same list as a single day's (`day`, from
 * `buildPickerCatalog`: the charts, then the Anchor catalogue and wearable
 * measures without one), each chart offered when the range has its measure
 * and otherwise shown disabled, saying so. A measure of the range the day's
 * list lacks (a person's own) is added. Without `day`, the range's measures.
 */
export const rangePickerCatalog = (
  metrics: readonly RangeMetric[],
  day?: Pick<PickerCatalog, "entries" | "charts">,
): PickerCatalog => {
  const metricFor = new Map<string, RangeMetric>();
  for (const metric of metrics)
    for (const id of [
      metric.id,
      ...rangeDayCharts([metric], day?.charts ?? []).map(({ id }) => id),
    ])
      if (!metricFor.has(id)) metricFor.set(id, metric);
  // Each range measure is offered once, by the first of the day's charts that
  // read it; a later one names that chart instead of claiming no readings.
  const usedBy = new Map<string, string>();
  const entries: PickerEntry[] = (day?.entries ?? []).map((entry) => {
    if (entry.chartId === null) return entry;
    const metric = metricFor.get(entry.chartId);
    if (!metric)
      return {
        ...entry,
        chartId: null,
        unavailableReason: YOUR_DAY_COPY.chartPicker.noRangeReadings,
      };
    const first = usedBy.get(metric.id);
    if (first !== undefined)
      return {
        ...entry,
        chartId: null,
        unavailableReason: YOUR_DAY_COPY.chartPicker.sameRangeMeasure(first),
      };
    usedBy.set(metric.id, entry.label);
    return { ...entry, chartId: metric.id };
  });
  entries.push(...metrics.filter(({ id }) => !usedBy.has(id)).map(metricEntry));
  const categories = [...new Set(entries.map(({ category }) => category))].sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  return { entries, categories, charts: [] };
};

/**
 * The single-day charts behind a range's measures, so the particles follow
 * the range's picks: the chart with the measure's id, else (a person's own
 * measure) the charts that read the same measure.
 */
export const rangeDayCharts = (
  metrics: readonly RangeMetric[],
  charts: readonly YourDayChartDefinition[],
): YourDayChartDefinition[] => {
  const found = new Map<YourDayChartId, YourDayChartDefinition>();
  for (const metric of metrics) {
    const own = charts.find(({ id }) => id === metric.id);
    if (own) {
      found.set(own.id, own);
      continue;
    }
    if (metric.measure === undefined) continue;
    for (const chart of charts) {
      const first = chart.observations?.[0];
      if (first && observationMeasure(first) === metric.measure)
        found.set(chart.id, chart);
    }
  }
  return [...found.values()];
};

/** The measures to start a range with: the preferred ones it has, else its first few. */
export const defaultRangeCharts = (
  metrics: readonly RangeMetric[],
  preferred: readonly YourDayChartId[] = [],
  count = 4,
): readonly YourDayChartId[] => {
  const ids = metrics.map(({ id }) => id);
  const picked = preferred.filter((id) => ids.includes(id));
  return (picked.length > 0 ? picked : ids.slice(0, count)).slice(
    0,
    DEFAULT_YOUR_DAY_CHARTS,
  );
};
