"use client";

import {
  Consistency,
  InsightCard,
  StreakGrid,
  WeeklyBars,
} from "@/infrastructure/charts/kit";
import { EMPTY_VALUE, formatDate, formatNumber } from "@/infrastructure/format-measure";
import { type NightSummary } from "@/packages/query-tools/replay/nights";

import { type Category } from "@/infrastructure/charts/category-token";
import { type ReactNode } from "react";

import { ChartDataSource } from "../shared/chart-data-source";
import { CalendarLegend, nightlySentence } from "../shared/kit-day-cards";
import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { SLEEP_CHART_ID, type YourDayChartId } from "../day/charts/your-day-charts";
import {
  pickBucket,
  rangeCardActions,
  RangeMetricCard,
} from "../day/range/range-metric-card";
import {
  type PickDay,
  type RangeCardsView,
  type RangeMetric,
} from "../day/range/range-metrics";
import { ChartPulse } from "../day/chart-pulse";
import { type DayCards } from "@/packages/query-tools/replay/sleep-cards";
import { bucketOf, bucketValues, rangeBuckets } from "../day/range/range-buckets";

/**
 * A range in Your Day on the chart kit (#866): how the nights and days of the
 * range went, with the day under the replay cursor highlighted on each card.
 * A pick on the calendar moves the replay there; the range belongs to Your Day.
 */

/** What the range's cards draw of each day. */
export type RangeDayCards = Pick<DayCards, "day" | "score" | "stepsTotal">;

const COPY = YOUR_TEN_DAYS_COPY;

const WORDS = [
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

/** "Seven nights", "Ten nights", "30 nights": words up to ten, then figures. */
export const nightsTitle = (count: number): string =>
  `${WORDS[count - 1] ?? String(count)} ${count === 1 ? "night" : "nights"}`;

/** "Tue 27 Oct": the weekday date without the year. */
const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

const longWeekday = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  });

const addDays = (day: string, count: number): string => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

/**
 * The night that ended on `day`: "Monday night" within the last week of
 * the record, else "the night of Mon 26 Oct".
 */
export const nightWords = (day: string, lastOnRecord: string): string => {
  const evening = addDays(day, -1);
  return addDays(lastOnRecord, -7) < day
    ? COPY.nightByWeekday(longWeekday(evening))
    : COPY.nightByDate(shortDay(evening));
};

const dayWords = (day: string, lastOnRecord: string): string =>
  COPY.onDay(addDays(lastOnRecord, -7) < day ? longWeekday(day) : shortDay(day));

const usualOf = (night: NightSummary, key: "resting_heart_rate" | "hrv") => {
  const baseline = night.baselines[key];
  return baseline.state === "available" ? baseline.median : null;
};

const valueOf = (night: NightSummary, key: "resting_heart_rate" | "hrv") => {
  const value = night[key];
  return value.state === "available" ? value.value : null;
};

/** Bars start a little under the lowest value, so a few beats' difference reads. */
const floorOf = (values: readonly (number | null)[]): number | undefined => {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0
    ? undefined
    : Math.max(0, Math.floor(Math.min(...present) * 0.85));
};

const NightlyCard = ({
  nights,
  selected,
  keyName,
  label,
  name,
  unit,
  lastOnRecord,
  headerAction,
  onPickDay,
  times,
}: Readonly<{
  nights: readonly NightSummary[];
  selected: number;
  keyName: "resting_heart_rate" | "hrv";
  label: string;
  name: string;
  unit: string;
  lastOnRecord: string;
  headerAction?: ReactNode;
  onPickDay?: PickDay;
  /** When each night's reading was taken, so a bar moves the replay to it. */
  times?: readonly (string | null)[];
}>) => {
  const night = nights[selected]!;
  const value = valueOf(night, keyName);
  const usual = usualOf(night, keyName);
  const daily = nights.map((one) => valueOf(one, keyName));
  const buckets = rangeBuckets(nights.map((one) => one.day));
  const weekly = buckets.length < nights.length;
  const values = weekly ? bucketValues(daily, buckets, "mean") : daily;
  const bucketDays = (index: number) => {
    const bucket = buckets[index]!;
    return weekly
      ? COPY.weekOf(shortDay(bucket.first), shortDay(bucket.last))
      : shortDay(bucket.first);
  };
  return (
    <InsightCard
      category="heart"
      label={label}
      sentence={nightlySentence(
        name,
        unit,
        value,
        usual,
        nightWords(night.day, lastOnRecord),
      )}
      interactive
      headerMeta={<ChartDataSource kind="measured" note={COPY.note.nightly} />}
      headerAction={headerAction}
    >
      <Consistency
        category="heart"
        label={label}
        values={values}
        readouts={values.map((one, index) =>
          one === null
            ? `${bucketDays(index)} · ${COPY.readoutNoData}`
            : `${bucketDays(index)} · ${weekly ? `${COPY.weeklyAverage} ` : ""}${formatNumber(one, 0)} ${unit}`,
        )}
        target={usual}
        highlight={bucketOf(buckets, selected)}
        floor={floorOf([...daily, usual])}
        reference={{
          label: COPY.usual,
          value: usual === null ? EMPTY_VALUE : formatNumber(usual, 0),
          unit,
        }}
        last={{
          label: shortDay(night.day),
          value: value === null ? EMPTY_VALUE : formatNumber(value, 0),
          unit,
        }}
        axis={[shortDay(nights[0]!.day), shortDay(nights.at(-1)!.day)]}
        onPick={pickBucket(buckets, onPickDay, times)}
      />
      {onPickDay && <p className="sr-only">{YOUR_DAY_COPY.range.barHint}</p>}
    </InsightCard>
  );
};

const WeekCard = ({
  cards,
  headerAction,
  onPickDay,
}: Readonly<{
  cards: readonly RangeDayCards[];
  headerAction?: ReactNode;
  onPickDay?: PickDay;
}>) => {
  const totals = cards.map((one) => one.stepsTotal);
  const present = totals.filter((value): value is number => value !== null);
  const average =
    present.length === 0
      ? null
      : Math.round(present.reduce((a, b) => a + b, 0) / present.length);
  return (
    <InsightCard
      category="steps"
      label={COPY.label.weekly}
      sentence={
        average === null
          ? COPY.noWeekly
          : COPY.weekly(formatNumber(average, 0), present.length)
      }
      interactive
      headerMeta={<ChartDataSource kind="derived" note={COPY.note.weekly} />}
      headerAction={headerAction}
    >
      <WeeklyBars
        category="steps"
        label={COPY.label.weekly}
        values={totals}
        readouts={cards.map((one, index) =>
          totals[index] === null
            ? `${shortDay(one.day)} · ${COPY.readoutNoData}`
            : `${shortDay(one.day)} · ${formatNumber(totals[index]!, 0)} steps`,
        )}
        average={average}
        caption={COPY.averageSteps}
        hero={average === null ? EMPTY_VALUE : formatNumber(average, 0)}
        letters={cards.map((one) => longWeekday(one.day)[0]!)}
        onPick={pickBucket(
          cards.map(({ day }) => ({ first: day })),
          onPickDay,
        )}
      />
      {onPickDay && <p className="sr-only">{YOUR_DAY_COPY.range.barHint}</p>}
    </InsightCard>
  );
};

/**
 * A measure across the range: a bar a day (a week, for long ranges), the
 * replay's day highlighted, and the range's median as the line.
 */
const TrendCard = ({
  category,
  label,
  sentence,
  values,
  days,
  selected,
  unit,
  how,
  note,
  headerAction,
  onPickDay,
}: Readonly<{
  category: Category;
  label: string;
  sentence: string;
  values: readonly (number | null)[];
  days: readonly string[];
  selected: number;
  unit: string;
  how: "mean" | "sum";
  /** How the measure is worked out, for the info button. */
  note: string;
  headerAction?: ReactNode;
  onPickDay?: PickDay;
}>) => {
  const buckets = rangeBuckets(days);
  const weekly = buckets.length < days.length;
  const bars = weekly ? bucketValues(values, buckets, how) : values;
  const present = bars.filter((one): one is number => one !== null).sort((a, b) => a - b);
  const median = present.length === 0 ? null : present[Math.floor(present.length / 2)]!;
  const words = (index: number) => {
    const bucket = buckets[index]!;
    return weekly
      ? COPY.weekOf(shortDay(bucket.first), shortDay(bucket.last))
      : shortDay(bucket.first);
  };
  const value = values[selected] ?? null;
  return (
    <InsightCard
      category={category}
      label={label}
      sentence={sentence}
      interactive
      headerMeta={<ChartDataSource kind="derived" note={note} />}
      headerAction={headerAction}
    >
      <Consistency
        category={category}
        label={label}
        values={bars}
        readouts={bars.map((one, index) =>
          one === null
            ? `${words(index)} · ${COPY.readoutNoData}`
            : `${words(index)} · ${formatNumber(one, 0)} ${unit}`,
        )}
        target={median}
        highlight={bucketOf(buckets, selected)}
        reference={{
          label: weekly ? COPY.weeklyMedian : COPY.rangeMedian,
          value: median === null ? EMPTY_VALUE : formatNumber(median, 0),
          unit,
        }}
        last={{
          label: shortDay(days[selected]!),
          value: value === null ? EMPTY_VALUE : formatNumber(value, 0),
          unit,
        }}
        axis={[shortDay(days[0]!), shortDay(days.at(-1)!)]}
        onPick={pickBucket(buckets, onPickDay)}
      />
      {onPickDay && <p className="sr-only">{YOUR_DAY_COPY.range.barHint}</p>}
    </InsightCard>
  );
};

export type CalendarDay = Readonly<{ date: string; measured: boolean }>;

const CalendarCard = ({
  calendar,
  selectedDay,
  onPick,
}: Readonly<{
  calendar: readonly CalendarDay[];
  selectedDay: string;
  onPick: (day: string) => void;
}>) => (
  <InsightCard
    category="heart"
    label={COPY.label.nights}
    sentence={COPY.measuredNights(
      calendar.filter((day) => day.measured).length,
      calendar.length,
    )}
    interactive
    headerMeta={<ChartDataSource kind="derived" note={COPY.note.nights} />}
  >
    {/* A year is 53 weeks: the grid scrolls inside the card, not the page. The
        cap fits a month, so the calendar never makes the range's cards, which
        share its height, much taller than their charts. */}
    <div className="max-h-[16rem] overflow-y-auto overscroll-y-contain p-1">
      <StreakGrid
        category="heart"
        label={COPY.label.nights}
        days={calendar.map((day) => ({
          date: day.date,
          done: day.measured,
          readout: `${shortDay(day.date)} · ${day.measured ? COPY.readoutMeasured : COPY.readoutNoData}`,
        }))}
        today={calendar.at(-1)?.date ?? selectedDay}
        selected={selectedDay}
        onSelect={onPick}
      />
    </div>
    <CalendarLegend />
    <p className="sr-only">{COPY.calendarHint}</p>
  </InsightCard>
);

/** Every night's numbers as a table, for a screen reader; the cards show one night. */
const NightsTable = ({
  nights,
  cards,
  title,
}: Readonly<{
  nights: readonly NightSummary[];
  cards: readonly RangeDayCards[];
  title: string;
}>) => (
  <table className="sr-only">
    <caption>{COPY.table.caption(title)}</caption>
    <thead>
      <tr>
        <th scope="col">{COPY.table.date}</th>
        <th scope="col">{COPY.table.resting}</th>
        <th scope="col">{COPY.table.hrv}</th>
        <th scope="col">{COPY.table.score}</th>
        <th scope="col">{COPY.table.steps}</th>
      </tr>
    </thead>
    <tbody>
      {nights.map((night, index) => {
        const resting = valueOf(night, "resting_heart_rate");
        const hrv = valueOf(night, "hrv");
        const card = cards[index];
        return (
          <tr key={night.day}>
            <th scope="row">{formatDate(night.day, "weekday")}</th>
            <td>{resting === null ? EMPTY_VALUE : `${formatNumber(resting, 0)} bpm`}</td>
            <td>{hrv === null ? EMPTY_VALUE : `${formatNumber(hrv, 0)} ms`}</td>
            <td>{card?.score ? String(card.score.score) : EMPTY_VALUE}</td>
            <td>
              {card?.stepsTotal == null ? EMPTY_VALUE : formatNumber(card.stepsTotal, 0)}
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);

/**
 * The range's nights, with `currentDay` (the replay's) highlighted, and a
 * card for each measure picked with "Add biomarkers", each removable as on a
 * single day. A pick on the calendar reports the night; Your Day moves the
 * replay to it.
 */
export const TenDaysBoard = ({
  nights,
  cards,
  metrics,
  chartIds,
  onRemove,
  cardAction,
  emptyText = YOUR_DAY_COPY.chart.empty,
  currentDay,
  onPickDay,
}: Readonly<{
  nights: readonly NightSummary[];
  cards: readonly RangeDayCards[];
  metrics: readonly RangeMetric[];
  chartIds: readonly YourDayChartId[];
  /** Absent when the cards cannot be removed. */
  onRemove?: (id: YourDayChartId) => void;
  cardAction?: RangeCardsView["cardAction"];
  emptyText?: string;
  currentDay: string;
  onPickDay: PickDay;
}>) => {
  const days = nights.map((night) => night.day);
  const selected = Math.max(0, days.indexOf(currentDay));
  const night = nights[selected];
  const card = cards[selected];
  const lastOnRecord = days.at(-1) ?? "";
  if (night === undefined || card === undefined) return null;
  const when = nightWords(night.day, lastOnRecord);
  const today = dayWords(night.day, lastOnRecord);
  const calendar = nights.map((one) => ({
    date: one.day,
    measured:
      one.resting_heart_rate.state === "available" || one.hrv.state === "available",
  }));
  const remove = (metric: RangeMetric) => rangeCardActions(metric, cardAction, onRemove);
  // The sleep, night and steps measures keep their richer cards; the rest share one.
  const cardFor = (metric: RangeMetric) =>
    metric.id === SLEEP_CHART_ID ? (
      <TrendCard
        category="sleep"
        label={COPY.label.scoreTrend}
        sentence={
          card.score === null
            ? COPY.noScore(when)
            : COPY.scoreSummary(card.score.score, when)
        }
        values={metric.values}
        days={days}
        selected={selected}
        unit=""
        how="mean"
        note={COPY.note.scoreTrend}
        headerAction={remove(metric)}
        onPickDay={onPickDay}
      />
    ) : metric.id === "resting_heart_rate" || metric.id === "hrv_rmssd" ? (
      <NightlyCard
        nights={nights}
        selected={selected}
        keyName={metric.id === "hrv_rmssd" ? "hrv" : "resting_heart_rate"}
        label={metric.id === "hrv_rmssd" ? COPY.label.hrvTrend : COPY.label.restingTrend}
        name={metric.id === "hrv_rmssd" ? "HRV" : "resting heart rate"}
        unit={metric.id === "hrv_rmssd" ? "ms" : "bpm"}
        lastOnRecord={lastOnRecord}
        headerAction={remove(metric)}
        onPickDay={onPickDay}
        times={metric.times}
      />
    ) : metric.id === "steps" ? (
      days.length === 7 ? (
        <WeekCard cards={cards} headerAction={remove(metric)} onPickDay={onPickDay} />
      ) : (
        <TrendCard
          category="steps"
          label={COPY.label.stepsTrend}
          sentence={
            card.stepsTotal === null
              ? COPY.noSteps(today)
              : COPY.stepsTotal(formatNumber(card.stepsTotal, 0), today)
          }
          values={metric.values}
          days={days}
          selected={selected}
          unit="steps"
          how="mean"
          note={COPY.note.stepsTrend}
          headerAction={remove(metric)}
          onPickDay={onPickDay}
        />
      )
    ) : (
      <RangeMetricCard
        metric={metric}
        days={days}
        selected={selected}
        headerAction={remove(metric)}
        onPickDay={onPickDay}
      />
    );
  const shown = chartIds.flatMap((id) => metrics.filter((metric) => metric.id === id));
  return (
    <section
      className="your-day-range @container/range flex min-w-0 flex-col gap-4"
      // The date picker already names the range; the section keeps it for screen readers.
      aria-label={`${nightsTitle(days.length)}: ${COPY.range(formatDate(days[0], "short"), formatDate(days.at(-1), "long"))}`}
    >
      <div className="ten-days-board">
        <CalendarCard calendar={calendar} selectedDay={night.day} onPick={onPickDay} />
        {shown.map((metric) => (
          <div key={metric.id} className="min-w-0">
            <ChartPulse id={metric.id}>{cardFor(metric)}</ChartPulse>
          </div>
        ))}
        {shown.length === 0 && (
          <p className="surface text-muted-foreground grid place-items-center p-4 text-center text-sm">
            {emptyText}
          </p>
        )}
      </div>
      <NightsTable nights={nights} cards={cards} title={nightsTitle(days.length)} />
      {night.notice === null ? null : (
        <p className="text-muted-foreground text-xs">{night.notice}</p>
      )}
    </section>
  );
};
