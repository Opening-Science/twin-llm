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
  /step|activity/i.test(metric.unit) || /step|activity/i.test(metric.label)
    ? "steps"
    : /bpm|\/min|heart/i.test(`${metric.unit} ${metric.label}`)
      ? "heart"
      : "vitals";

const decimalsOf = (values: readonly (number | null)[]): number =>
  values.some((value) => value !== null && Math.abs(value) < 100) ? 1 : 0;

/** A bar's pick as a day for the replay: the bucket's first day (a week's bar, its Monday). */
export const pickBucket = (
  buckets: readonly Readonly<{ first: string }>[],
  onPickDay: ((day: string) => void) | undefined,
) =>
  onPickDay === undefined
    ? undefined
    : (index: number) => {
        const bucket = buckets[index];
        if (bucket) onPickDay(bucket.first);
      };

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
  onPickDay,
}: Readonly<{
  metric: RangeMetric;
  days: readonly string[];
  /** Position of the replay's day in `days`. */
  selected: number;
  headerAction?: ReactNode;
  /** Moves the replay to a bar's day (a week's bar: its first day). */
  onPickDay?: (day: string) => void;
}>) => {
  const buckets = rangeBuckets(days);
  const weekly = buckets.length < days.length;
  const values = weekly
    ? bucketValues(metric.values, buckets, metric.aggregation === "sum" ? "sum" : "mean")
    : metric.values;
  const how = metric.aggregation === "sum" ? "sum" : "mean";
  const parts = metric.parts?.map((part) => ({
    ...part,
    values: weekly ? bucketValues(part.values, buckets, how) : part.values,
  }));
  // Minutes stacked by part read as whole minutes.
  const decimals = parts ? 0 : decimalsOf(metric.values);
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
  /** "Light 15 · Moderate 45", the parts behind one bar, so the stack is never colour alone. */
  const partWords = (index: number) =>
    parts
      ?.flatMap(({ label, values: part }) => {
        const one = part[index] ?? null;
        return one === null || one === 0 ? [] : [`${label} ${formatNumber(one, 0)}`];
      })
      .join(" · ");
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
        readouts={values.map((one, index) => {
          if (one === null) return `${words(index)} · ${COPY.readoutNoData}`;
          const total =
            `${words(index)} · ${formatNumber(one, decimals)} ${metric.unit}`.trim();
          const detail = partWords(index);
          return detail ? `${total} (${detail})` : total;
        })}
        stacks={parts}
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
        onPick={pickBucket(buckets, onPickDay)}
      />
      {onPickDay && <p className="sr-only">{COPY.barHint}</p>}
      {parts && (
        <ul className="text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {[...parts].reverse().map(({ label, color }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              {label}
            </li>
          ))}
        </ul>
      )}
    </InsightCard>
  );
};
