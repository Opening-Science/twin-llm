import { type ReactNode } from "react";

import { type OrganSystem } from "@/packages/anatomy/systems";

import { SYSTEM_LABEL } from "../../anatomy/anatomy-copy";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { DEFAULT_YOUR_DAY_CHARTS, type YourDayChartId } from "../charts/your-day-charts";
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
  /** The atlas groups the measure maps to, as a single day's chart would (`your-day-organs.ts`). */
  organs?: readonly string[];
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

type PickerCatalog = ReturnType<typeof buildPickerCatalog>;

/** The picker's catalog for a range: one entry per measure the range has. */
export const rangePickerCatalog = (metrics: readonly RangeMetric[]): PickerCatalog => {
  const entries = metrics.map((metric): PickerEntry => ({
    id: metric.id,
    chartId: metric.id,
    label: metric.label,
    unit: metric.unit || null,
    category: SYSTEM_LABEL[metric.system],
    provider: metric.source,
    description: YOUR_DAY_COPY.range.aggregation[metric.aggregation],
    search: `${metric.label} ${metric.unit}`,
  }));
  const categories = [...new Set(entries.map(({ category }) => category))].sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  return { entries, categories, charts: [] };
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
