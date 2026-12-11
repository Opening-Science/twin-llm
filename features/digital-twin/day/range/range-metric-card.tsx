"use client";

import { type ReactNode } from "react";

import { Consistency, InsightCard } from "@/infrastructure/charts/kit";
import { type Category } from "@/infrastructure/charts/category-token";
import { EMPTY_VALUE, formatDate, formatNumber } from "@/infrastructure/format-measure";

import { ChartDataSource } from "../../shared/chart-data-source";
import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../../twin-page-copy";
import { RemoveChartButton } from "../kit/your-day-kit-cards";
import { type YourDayChartId } from "../charts/your-day-charts";
import { bucketOf, bucketValues, rangeBuckets } from "./range-buckets";
import { type RangeCardsView, type RangeMetric } from "./range-metrics";

const COPY = YOUR_DAY_COPY.range;

const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

const categoryOf = (metric: RangeMetric): Category =>
  /step/i.test(metric.unit) || /step/i.test(metric.label)
    ? "steps"
    : /bpm|\/min|heart/i.test(`${metric.unit} ${metric.label}`)
      ? "heart"
      : "vitals";

const decimalsOf = (values: readonly (number | null)[]): number =>
  values.some((value) => value !== null && Math.abs(value) < 100) ? 1 : 0;

/** A range card's header actions: any extra action, then remove when the card can go. */
export const rangeCardActions = (
  metric: RangeMetric,
  cardAction: RangeCardsView["cardAction"],
  onRemove: ((id: YourDayChartId) => void) | undefined,
): ReactNode => {
  const action = cardAction?.(metric);
  if (!action && !onRemove) return undefined;
  return (
    <>
      {action}
      {onRemove && (
        <RemoveChartButton label={metric.label} onRemove={() => onRemove(metric.id)} />
      )}
    </>
  );
};

/**
 * One measure across the range: a bar a day (a week, for long ranges), the
 * replay's day highlighted, the range's median as the line.
 */
export const RangeMetricCard = ({
  metric,
  days,
  selected,
  headerAction,
}: Readonly<{
  metric: RangeMetric;
  days: readonly string[];
  /** Position of the replay's day in `days`. */
  selected: number;
  headerAction?: ReactNode;
}>) => {
  const buckets = rangeBuckets(days);
  const weekly = buckets.length < days.length;
  const values = weekly
    ? bucketValues(metric.values, buckets, metric.aggregation === "sum" ? "sum" : "mean")
    : metric.values;
  const decimals = decimalsOf(metric.values);
  const value = metric.values[selected] ?? null;
  const day = days[selected]!;
  const present = metric.values.filter((one): one is number => one !== null);
  const usual =
    present.length === 0
      ? null
      : [...present].sort((a, b) => a - b)[Math.floor(present.length / 2)]!;
  const words = (index: number) => {
    const bucket = buckets[index]!;
    return weekly
      ? YOUR_TEN_DAYS_COPY.weekOf(shortDay(bucket.first), shortDay(bucket.last))
      : shortDay(bucket.first);
  };
  const category = categoryOf(metric);
  return (
    <InsightCard
      category={category}
      label={metric.label}
      sentence={
        value === null
          ? COPY.noDayValue(metric.label, shortDay(day))
          : COPY.dayValue(
              metric.label,
              formatNumber(value, decimals),
              metric.unit,
              shortDay(day),
            )
      }
      interactive
      headerMeta={
        <ChartDataSource
          kind={metric.provenance}
          note={`${COPY.aggregation[metric.aggregation]} · ${metric.source}`}
        />
      }
      headerAction={headerAction}
    >
      <Consistency
        category={category}
        label={metric.label}
        values={values}
        readouts={values.map((one, index) =>
          one === null
            ? `${words(index)} · ${COPY.readoutNoData}`
            : `${words(index)} · ${formatNumber(one, decimals)} ${metric.unit}`.trim(),
        )}
        target={usual}
        highlight={bucketOf(buckets, selected)}
        reference={{
          label: YOUR_TEN_DAYS_COPY.rangeMedian,
          value: usual === null ? EMPTY_VALUE : formatNumber(usual, decimals),
          unit: metric.unit,
        }}
        last={{
          label: shortDay(day),
          value: value === null ? EMPTY_VALUE : formatNumber(value, decimals),
          unit: metric.unit,
        }}
        axis={[shortDay(days[0]!), shortDay(days.at(-1)!)]}
      />
    </InsightCard>
  );
};
