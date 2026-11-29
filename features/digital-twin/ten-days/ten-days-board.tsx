"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  categoryTextClass,
  Consistency,
  CumulativeDay,
  Hypnogram,
  hoursMinutes,
  InsightCard,
  RangeBars,
  ScoreRing,
  StreakGrid,
  WeeklyBars,
} from "@/infrastructure/charts/kit";
import { EMPTY_VALUE, formatDate, formatNumber } from "@/infrastructure/format-measure";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";
import { type NightSummary } from "@/packages/query-tools/replay/nights";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { type DayCards } from "./ten-days-cards";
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
    ? `${longWeekday(evening)} night`
    : `the night of ${formatDate(evening, "weekday").replace(/ \d{4}$/, "")}`;
};

const dayWords = (day: string, lastOnRecord: string): string =>
  addDays(lastOnRecord, -7) < day
    ? longWeekday(day)
    : formatDate(day, "weekday").replace(/ \d{4}$/, "");

const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

const Tag = ({
  kind,
  note,
}: Readonly<{ kind: "measured" | "derived"; note?: string }>) => (
  <p className="text-muted-foreground flex items-center gap-2 text-xs">
    <span className="provenance-tag" data-provenance={kind}>
      {kind === "measured" ? COPY.measured : COPY.derived}
    </span>
    {note}
  </p>
);

const usualOf = (night: NightSummary, key: "resting_heart_rate" | "hrv") => {
  const baseline = night.baselines[key];
  return baseline.state === "available" ? baseline.median : null;
};

const valueOf = (night: NightSummary, key: "resting_heart_rate" | "hrv") => {
  const value = night[key];
  return value.state === "available" ? value.value : null;
};

const nightlySentence = (
  name: string,
  unit: string,
  value: number | null,
  usual: number | null,
  when: string,
): string => {
  if (value === null) return `No ${name} was recorded on ${when}.`;
  const lead = `${name[0]!.toUpperCase()}${name.slice(1)} was ${formatNumber(value, 0)} ${unit} on ${when}`;
  if (usual === null) return `${lead}; a usual needs 7 nights on record.`;
  const gap = Math.round(value - usual);
  return gap === 0
    ? `${lead}, the same as your usual.`
    : `${lead}, ${Math.abs(gap)} ${gap > 0 ? "above" : "below"} your usual.`;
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
            ? `${shortDay(one.day)} · no data`
            : `${shortDay(one.day)} · ${formatNumber(values[index]!, 0)} ${unit}`,
        )}
        target={usual}
        highlight={selected}
        floor={floorOf([...values, usual])}
        reference={{
          label: "Usual",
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
      <Tag kind="measured" note="Usual: median of the 28 days before." />
    </InsightCard>
  );
};

const StagesCard = ({ cards, when }: Readonly<{ cards: DayCards; when: string }>) => {
  const stages = cards.stages;
  if (stages === null) {
    return (
      <InsightCard
        category="sleep"
        label="Sleep: Stages"
        state="empty"
        sentence={`No sleep was recorded on ${when}.`}
        emptyNote="No data"
      >
        <Hypnogram category="sleep" state="empty" />
      </InsightCard>
    );
  }
  return (
    <InsightCard
      category="sleep"
      label="Sleep: Stages"
      sentence={`You spent ${hoursMinutes(stages.minutes.deep)} in deep sleep on ${when}.`}
      interactive
    >
      <Hypnogram
        category="sleep"
        label="Sleep: Stages"
        spans={stages.spans.map((span) => ({
          ...span,
          readout: `${span.stage === "rem" ? "REM" : `${span.stage[0]!.toUpperCase()}${span.stage.slice(1)}`} · ${hoursMinutes(Math.round(span.end - span.start))}`,
        }))}
        axis={[stages.bed, stages.wake]}
        duration={(minutes) => hoursMinutes(Math.round(minutes))}
      />
      <Tag kind="measured" note="Synthetic stages (demo)." />
    </InsightCard>
  );
};

const ScoreCard = ({ cards, when }: Readonly<{ cards: DayCards; when: string }>) => {
  const score = cards.score;
  if (score === null) {
    return (
      <InsightCard
        category="sleep"
        label="Sleep: Score"
        state="empty"
        sentence={`No sleep score for ${when}.`}
        emptyNote={cards.scoreGap ?? "No data"}
      >
        <ScoreRing
          category="sleep"
          state="empty"
          title="Sleep score"
          band=""
          parts={[]}
        />
      </InsightCard>
    );
  }
  return (
    <InsightCard
      category="sleep"
      label="Sleep: Score"
      sentence={`Your sleep score was ${score.score} on ${when}, from duration, bedtime and interruptions.`}
      interactive
    >
      <ScoreRing
        category="sleep"
        label="Sleep: Score"
        title="Sleep score"
        band={score.band}
        parts={score.parts.map((part) => ({
          ...part,
          readout: `${part.label} · ${part.value} of ${part.max}`,
        }))}
      />
      <Tag kind="derived" />
      <details className="text-muted-foreground text-xs">
        <summary className="cursor-pointer">{COPY.howWorkedOut}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
          {score.parts.map((part) => (
            <li
              key={part.label}
            >{`${part.label} (${part.value} of ${part.max}): ${part.rule}`}</li>
          ))}
        </ul>
      </details>
    </InsightCard>
  );
};

const HeartCard = ({ cards, when }: Readonly<{ cards: DayCards; when: string }>) => {
  const hours = cards.hours;
  const present = (hours ?? []).filter((hour) => hour !== null);
  if (hours === null || present.length === 0) {
    return (
      <InsightCard
        category="heart"
        label="Heart rate"
        state="empty"
        sentence={`No heart rate was recorded on ${when}.`}
        emptyNote="No data"
      >
        <RangeBars category="heart" state="empty" buckets={[]} />
      </InsightCard>
    );
  }
  const low = Math.min(...present.map((hour) => hour.min));
  const high = Math.max(...present.map((hour) => hour.max));
  return (
    <InsightCard
      category="heart"
      label="Heart rate"
      sentence={`Your heart rate ranged from ${low} to ${high} beats per minute on ${when}.`}
      interactive
    >
      <RangeBars
        category="heart"
        label="Heart rate"
        unit="bpm"
        buckets={hours.map((hour, index) =>
          hour === null
            ? null
            : {
                ...hour,
                readout: `${String(index).padStart(2, "0")}:00 · ${hour.min} to ${hour.max} bpm`,
              },
        )}
        axis={["00:00", "24:00"]}
      />
      <Tag kind="derived" note="Lowest to highest, hour by hour." />
    </InsightCard>
  );
};

const StepsCard = ({ cards, when }: Readonly<{ cards: DayCards; when: string }>) => {
  const steps = cards.steps;
  if (steps === null) {
    return (
      <InsightCard
        category="steps"
        label="Steps"
        state="empty"
        sentence={`No steps were recorded on ${when}.`}
        emptyNote="No data"
      >
        <CumulativeDay category="steps" state="empty" today={[]} average={[]} now={0} />
      </InsightCard>
    );
  }
  const total = formatNumber(steps.total, 0);
  const sentence =
    steps.usualByNow === null
      ? `${total} steps on ${when}; a usual needs 7 days on record.`
      : steps.total >= steps.usualByNow
        ? `${total} steps on ${when}, more than usual by ${steps.now === 1 ? "the end of the day" : "then"}.`
        : `${total} steps on ${when}, fewer than usual by ${steps.now === 1 ? "the end of the day" : "then"}.`;
  return (
    <InsightCard category="steps" label="Steps" sentence={sentence} interactive>
      <CumulativeDay
        category="steps"
        label="Steps"
        today={steps.today.map((sample) => ({
          ...sample,
          readout: `${String(Math.round(sample.at * 24)).padStart(2, "0")}:00 · ${formatNumber(sample.value, 0)} steps`,
        }))}
        average={steps.usual ?? []}
        now={steps.now}
        axis={["00:00", "12:00", "24:00"]}
      />
      <Tag kind="derived" note="Grey is your usual by the same hour." />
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
      label="Steps: Weekly"
      sentence={
        average === null
          ? "No steps were recorded in these 7 days."
          : `You averaged ${formatNumber(average, 0)} steps a day on the ${present.length} days with steps.`
      }
      interactive
    >
      <WeeklyBars
        category="steps"
        label="Steps: Weekly"
        values={totals}
        readouts={cards.map((one, index) =>
          totals[index] === null
            ? `${shortDay(one.day)} · no data`
            : `${shortDay(one.day)} · ${formatNumber(totals[index]!, 0)} steps`,
        )}
        average={average}
        caption="Average steps"
        hero={average === null ? EMPTY_VALUE : formatNumber(average, 0)}
        letters={cards.map((one) => longWeekday(one.day)[0]!)}
      />
      <Tag kind="derived" note="Each day against the week's average." />
    </InsightCard>
  );
};

export type CalendarDay = Readonly<{ date: string; measured: boolean }>;

const Swatch = ({ className }: Readonly<{ className: string }>) => (
  <span
    aria-hidden="true"
    className={`inline-block size-3 shrink-0 rounded-[4px] ${className}`}
  />
);

/** The calendar's key, so a day's state is never colour alone. */
const Legend = () => (
  <ul className="text-muted-foreground mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs">
    <li className="flex items-center gap-1.5">
      <Swatch className={`${categoryTextClass("heart")} bg-current`} />
      Measured
    </li>
    <li className="flex items-center gap-1.5">
      <Swatch className="bg-chart-track" />
      No data
    </li>
    <li className="flex items-center gap-1.5">
      <Swatch className="border-foreground border-2" />
      Selected
    </li>
    <li className="flex items-center gap-1.5">
      <Swatch className="border-chart-track border-2" />
      Not shown
    </li>
  </ul>
);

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
    if (choice !== "custom" && start === null && days.includes(date)) {
      onPick(date);
      return;
    }
    // Custom, or a night outside those shown: the first tap starts a range, the second ends it.
    if (start === null) {
      setStart(date);
      return;
    }
    const [from, to] = start <= date ? [start, date] : [date, start];
    setStart(null);
    router.push(
      `${PATH}?${new URLSearchParams({ range: "custom", from, to }).toString()}`,
    );
  };
  return (
    <InsightCard
      category="heart"
      label="Nights"
      sentence={
        start === null
          ? `${measured} of ${days.length} nights measured.`
          : `From ${shortDay(start)}: now pick the last night.`
      }
      interactive
    >
      <StreakGrid
        category="heart"
        label="Nights"
        days={calendar.map((day) => ({
          date: day.date,
          done: day.measured,
          muted: !days.includes(day.date),
          readout: `${shortDay(day.date)} · ${day.measured ? "measured" : "no data"}`,
        }))}
        today={calendar.at(-1)?.date ?? selectedDay}
        selected={start ?? selectedDay}
        onSelect={pick}
      />
      <Legend />
    </InsightCard>
  );
};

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
          <StagesCard cards={card} when={when} />
        </div>
        <ScoreCard cards={card} when={when} />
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
          label="Resting heart rate"
          name="resting heart rate"
          unit="bpm"
          lastOnRecord={lastOnRecord}
        />
        <NightlyCard
          nights={nights}
          selected={selected}
          keyName="hrv"
          label="HRV"
          name="HRV"
          unit="ms"
          lastOnRecord={lastOnRecord}
        />
        <HeartCard cards={card} when={today} />
        <StepsCard cards={card} when={today} />
        {choice === "7" ? <WeekCard cards={cards} /> : null}
      </div>
      {night.notice === null ? null : (
        <p className="text-muted-foreground text-xs">{night.notice}</p>
      )}
    </section>
  );
};
