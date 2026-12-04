"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Consistency,
  InsightCard,
  StreakGrid,
  WeeklyBars,
} from "@/infrastructure/charts/kit";
import { EMPTY_VALUE, formatDate, formatNumber } from "@/infrastructure/format-measure";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";
import { type NightSummary } from "@/packages/query-tools/replay/nights";

import {
  CalendarLegend,
  HeartCard,
  nightlySentence,
  ScoreCard,
  StagesCard,
  StepsCard,
  Tag,
} from "../shared/kit-day-cards";
import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { type DayCards } from "@/packages/query-tools/replay/sleep-cards";
import { openDayHref } from "./ten-days-links";
import {
  nightsTitle,
  type RangeChoice,
  RANGE_CHOICES,
  rangeHref,
} from "./ten-days-range";

/**
 * Your 10-Days on the chart kit (#866): the deck's cards for the nights
 * shown and the night picked on the calendar. Every card leads with one
 * sentence comparing the night with the person's own usual.
 */

const COPY = YOUR_TEN_DAYS_COPY;
const PATH = "/digital-twin/your-10-days";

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
}: Readonly<{
  nights: readonly NightSummary[];
  selected: number;
  keyName: "resting_heart_rate" | "hrv";
  label: string;
  name: string;
  unit: string;
  lastOnRecord: string;
}>) => {
  const night = nights[selected]!;
  const value = valueOf(night, keyName);
  const usual = usualOf(night, keyName);
  const values = nights.map((one) => valueOf(one, keyName));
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
    >
      <Consistency
        category="heart"
        label={label}
        values={values}
        readouts={nights.map((one, index) =>
          values[index] === null
            ? `${shortDay(one.day)} · ${COPY.readoutNoData}`
            : `${shortDay(one.day)} · ${formatNumber(values[index]!, 0)} ${unit}`,
        )}
        target={usual}
        highlight={selected}
        floor={floorOf([...values, usual])}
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
      />
      <Tag kind="measured" note={COPY.note.nightly} />
    </InsightCard>
  );
};

const WeekCard = ({ cards }: Readonly<{ cards: readonly DayCards[] }>) => {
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
      />
      <Tag kind="derived" note={COPY.note.weekly} />
    </InsightCard>
  );
};

export type CalendarDay = Readonly<{ date: string; measured: boolean }>;

export type CalendarStep =
  | Readonly<{ kind: "select"; day: string }>
  | Readonly<{ kind: "start"; day: string }>
  | Readonly<{ kind: "range"; href: string }>;

/**
 * What a pick on the calendar does. A night among those shown is selected.
 * In Custom, or on a night outside those shown, the first pick starts a
 * range and the second sets it in the URL, either way round.
 */
export const calendarPick = ({
  choice,
  days,
  start,
  date,
}: Readonly<{
  choice: RangeChoice;
  days: readonly string[];
  start: string | null;
  date: string;
}>): CalendarStep => {
  if (choice !== "custom" && start === null && days.includes(date)) {
    return { kind: "select", day: date };
  }
  if (start === null) return { kind: "start", day: date };
  const [from, to] = start <= date ? [start, date] : [date, start];
  return {
    kind: "range",
    href: `${PATH}?${new URLSearchParams({ range: "custom", from, to }).toString()}`,
  };
};

const CalendarCard = ({
  calendar,
  days,
  selectedDay,
  choice,
  onPick,
}: Readonly<{
  calendar: readonly CalendarDay[];
  days: readonly string[];
  selectedDay: string;
  choice: RangeChoice;
  onPick: (day: string) => void;
}>) => {
  const router = useRouter();
  const [start, setStart] = useState<string | null>(null);
  const measured = calendar.filter(
    (day) => days.includes(day.date) && day.measured,
  ).length;
  const pick = (date: string) => {
    const step = calendarPick({ choice, days, start, date });
    if (step.kind === "select") onPick(step.day);
    else if (step.kind === "start") setStart(step.day);
    else {
      setStart(null);
      router.push(step.href);
    }
  };
  return (
    <InsightCard
      category="heart"
      label={COPY.label.nights}
      sentence={
        start === null
          ? COPY.measuredNights(measured, days.length)
          : COPY.pickLast(shortDay(start))
      }
      interactive
    >
      <StreakGrid
        category="heart"
        label={COPY.label.nights}
        days={calendar.map((day) => ({
          date: day.date,
          done: day.measured,
          muted: !days.includes(day.date),
          readout: `${shortDay(day.date)} · ${day.measured ? COPY.readoutMeasured : COPY.readoutNoData}`,
        }))}
        today={calendar.at(-1)?.date ?? selectedDay}
        selected={start ?? selectedDay}
        onSelect={pick}
      />
      <CalendarLegend notShown />
      <p className="sr-only">{COPY.calendarHint}</p>
    </InsightCard>
  );
};

/** Every night's numbers as a table, for a screen reader; the cards show one night. */
const NightsTable = ({
  nights,
  cards,
  title,
}: Readonly<{
  nights: readonly NightSummary[];
  cards: readonly DayCards[];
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

const RangePill = ({ choice }: Readonly<{ choice: RangeChoice }>) => (
  <nav aria-label={COPY.rangeNav} className="segmented self-start">
    {RANGE_CHOICES.map((one) => (
      <Link
        key={one}
        href={rangeHref(PATH, one)}
        prefetch={false}
        aria-current={one === choice ? "page" : undefined}
        className="segmented-item"
      >
        {COPY.rangeChoices[one]}
      </Link>
    ))}
  </nav>
);

export const TenDaysBoard = ({
  nights,
  cards,
  calendar,
  initialDay,
  choice,
  openable,
}: Readonly<{
  nights: readonly NightSummary[];
  cards: readonly DayCards[];
  calendar: readonly CalendarDay[];
  initialDay?: string;
  choice: RangeChoice;
  openable: readonly string[];
}>) => {
  const days = nights.map((night) => night.day);
  const [selected, setSelected] = useState(Math.max(0, days.indexOf(initialDay ?? "")));
  const night = nights[selected];
  const card = cards[selected];
  const lastOnRecord = calendar.at(-1)?.date ?? days.at(-1) ?? "";
  if (night === undefined || card === undefined) return null;
  const when = nightWords(night.day, lastOnRecord);
  const today = dayWords(night.day, lastOnRecord);
  return (
    <section className="page-stack mt-6 min-w-0" aria-labelledby="ten-days-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="ten-days-title" className="font-display text-2xl tracking-tight">
            {nightsTitle(days.length)}
          </h2>
          <p className="text-muted-foreground text-sm">
            {COPY.range(formatDate(days[0], "short"), formatDate(days.at(-1), "long"))}
          </p>
        </div>
        {night.notice === null ? null : (
          <StatusBadge tone="neutral">{COPY.synthetic}</StatusBadge>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePill choice={choice} />
        {openable.includes(night.day) ? (
          <Link href={openDayHref(night.day)} className="quiet-link">
            {COPY.openDay} <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>
      <div className="ten-days-board">
        <div className="ten-days-lead">
          <StagesCard stages={card.stages} when={when} />
        </div>
        <ScoreCard score={card.score} gap={card.scoreGap} when={when} />
        <CalendarCard
          calendar={calendar}
          days={days}
          selectedDay={night.day}
          choice={choice}
          onPick={(day) => setSelected(days.indexOf(day))}
        />
        <NightlyCard
          nights={nights}
          selected={selected}
          keyName="resting_heart_rate"
          label={COPY.label.resting}
          name="resting heart rate"
          unit="bpm"
          lastOnRecord={lastOnRecord}
        />
        <NightlyCard
          nights={nights}
          selected={selected}
          keyName="hrv"
          label={COPY.label.hrv}
          name="HRV"
          unit="ms"
          lastOnRecord={lastOnRecord}
        />
        <HeartCard hours={card.hours} when={today} />
        {/* Without the weekly card, Steps takes two places so the row closes. */}
        {choice === "7" ? (
          <>
            <StepsCard steps={card.steps} when={today} />
            <WeekCard cards={cards} />
          </>
        ) : (
          <div className="ten-days-wide">
            <StepsCard steps={card.steps} when={today} />
          </div>
        )}
      </div>
      <NightsTable nights={nights} cards={cards} title={nightsTitle(days.length)} />
      {night.notice === null ? null : (
        <p className="text-muted-foreground text-xs">{night.notice}</p>
      )}
    </section>
  );
};
