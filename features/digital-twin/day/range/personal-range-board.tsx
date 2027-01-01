"use client";

import { InsightCard, StreakGrid } from "@/infrastructure/charts/kit";
import { formatDate } from "@/infrastructure/format-measure";

import { ChartDataSource } from "../../shared/chart-data-source";
import { CalendarLegend } from "../../shared/kit-day-cards";
import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../../twin-page-copy";
import { type YourDayChartId } from "../charts/your-day-charts";
import type { PersonalRangeSummary } from "../data/your-day-personal-range";
import { rangeCardActions, RangeMetricCard } from "./range-metric-card";
import { ChartPulse } from "../chart-pulse";
import { type PickDay, type RangeCardsView } from "./range-metrics";

/**
 * A range of the person's own readings in Your Day (#866): which days have
 * readings, then a card for each measure picked with "Add biomarkers", with
 * a bar a day (a week, for long ranges) and the replay's day highlighted.
 * Days without a reading stay empty; nothing is filled in.
 */

const COPY = YOUR_DAY_COPY.range;

const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

export function PersonalRangeBoard({
  days,
  summary,
  currentDay,
  onPickDay,
  chartIds,
  onRemove,
  cardAction,
  emptyText = YOUR_DAY_COPY.chart.empty,
}: Readonly<{
  days: readonly string[];
  /** Null when the range could not be read; the days stay pickable. */
  summary: PersonalRangeSummary | null;
  /** The day under the replay cursor. */
  currentDay: string;
  /** Moves the replay to a day. */
  onPickDay: PickDay;
  /** The measures picked with "Add biomarkers", in order. */
  chartIds: readonly YourDayChartId[];
  /** Absent when the cards cannot be removed. */
  onRemove?: (id: YourDayChartId) => void;
  cardAction?: RangeCardsView["cardAction"];
  emptyText?: string;
}>) {
  const selected = Math.max(0, days.indexOf(currentDay));
  const metrics = summary?.metrics ?? [];
  const measured = new Set(
    days.filter((_, index) =>
      metrics.some((metric) => (metric.values[index] ?? null) !== null),
    ),
  );
  const shown = chartIds.flatMap((id) => metrics.filter((metric) => metric.id === id));
  return (
    <section
      className="your-day-range @container/range flex min-w-0 flex-col gap-4"
      // The date picker already names the range; the section keeps it for screen readers.
      aria-label={`${COPY.personalTitle(days.length)}: ${YOUR_TEN_DAYS_COPY.range(formatDate(days[0], "short"), formatDate(days.at(-1), "long"))}`}
    >
      {summary === null ? (
        <p role="alert" className="text-muted-foreground text-sm">
          {COPY.failed}
        </p>
      ) : (
        <>
          {summary.importedThrough !== null && (
            <p role="status" className="text-muted-foreground text-sm">
              {COPY.truncated(formatDate(summary.importedThrough, "short"))}
            </p>
          )}
          {summary.connected.length > 0 && (
            <p className="text-muted-foreground text-xs">{COPY.connectorWindow}</p>
          )}
          {metrics.length === 0 && (
            <p role="status" className="text-muted-foreground text-sm">
              {COPY.noMetrics}
            </p>
          )}
        </>
      )}
      <div className="ten-days-board">
        <InsightCard
          category="vitals"
          label={COPY.days}
          sentence={COPY.measuredDays(measured.size, days.length)}
          interactive
          headerMeta={<ChartDataSource kind="derived" note={COPY.daysNote} />}
        >
          <div className="max-h-[16rem] overflow-y-auto overscroll-y-contain p-1">
            <StreakGrid
              category="vitals"
              label={COPY.days}
              days={days.map((day) => ({
                date: day,
                done: measured.has(day),
                readout: `${shortDay(day)} · ${measured.has(day) ? YOUR_TEN_DAYS_COPY.readoutMeasured : COPY.readoutNoData}`,
              }))}
              today={days.at(-1) ?? currentDay}
              selected={days[selected]}
              onSelect={onPickDay}
            />
          </div>
          <CalendarLegend category="vitals" />
          <p className="sr-only">{COPY.calendarHint}</p>
        </InsightCard>
        {shown.map((metric) => (
          <ChartPulse key={metric.id} id={metric.id}>
            <RangeMetricCard
              metric={metric}
              days={days}
              selected={selected}
              headerAction={rangeCardActions(metric, cardAction, onRemove)}
              onPickDay={onPickDay}
            />
          </ChartPulse>
        ))}
        {metrics.length > 0 && shown.length === 0 && (
          <p className="surface text-muted-foreground col-span-full grid place-items-center p-4 text-center text-sm">
            {emptyText}
          </p>
        )}
      </div>
    </section>
  );
}
