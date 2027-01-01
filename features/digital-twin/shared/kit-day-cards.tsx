"use client";

import { type ReactNode } from "react";

import {
  CARD_TWO_COLUMNS,
  categoryTextClass,
  ComparisonPair,
  CumulativeDay,
  Hypnogram,
  hoursMinutes,
  InsightCard,
  RangeBars,
  ScoreRing,
} from "@/infrastructure/charts/kit";
import { type Category } from "@/infrastructure/charts/category-token";
import { EMPTY_VALUE, formatNumber } from "@/infrastructure/format-measure";
import {
  type HourRange,
  type NightStages,
  type SleepScore,
  type StepsDay,
} from "@/packages/query-tools/replay/sleep-cards";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { ChartDataSource, PROVENANCE_LABEL } from "./chart-data-source";

/**
 * The kit cards Your 10-Days and Your Day share (#866, #984): a night's
 * stages and sleep score, a day's heart rate hour by hour and its steps
 * against the usual, and a value against its usual. One copy for both
 * pages; each page passes the numbers and the words for when.
 */

const COPY = YOUR_TEN_DAYS_COPY;

/** Where a card's numbers come from: Measured, Derived or Synthetic, never colour alone. */
export const Tag = ({
  kind,
  note,
}: Readonly<{ kind: keyof typeof PROVENANCE_LABEL; note?: ReactNode }>) => (
  // The note goes under the tag where it does not fit beside it.
  <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <span className="provenance-tag" data-provenance={kind}>
      {PROVENANCE_LABEL[kind]}
    </span>
    {note}
  </p>
);

const stageWord = (stage: string): string =>
  stage === "rem" ? "REM" : `${stage[0]!.toUpperCase()}${stage.slice(1)}`;

export const StagesCard = ({
  stages,
  when,
  fillHeight = false,
  headerAction,
  headerProvenance = false,
  now,
}: Readonly<{
  stages: NightStages | null;
  when: string;
  fillHeight?: boolean;
  headerAction?: ReactNode;
  headerProvenance?: boolean;
  /** The replay time in minutes from going to sleep; the night is drawn up to it. */
  now?: number;
}>) => {
  if (stages === null) {
    return (
      <InsightCard
        category="sleep"
        label={COPY.label.stages}
        headerAction={headerAction}
        state="empty"
        sentence={COPY.noSleep(when)}
        emptyNote={COPY.noData}
        bodyClassName={fillHeight ? "flex min-h-0 flex-1 flex-col" : undefined}
      >
        <Hypnogram
          category="sleep"
          state="empty"
          compact={fillHeight}
          fillHeight={fillHeight}
        />
      </InsightCard>
    );
  }
  const nightEnd = Math.max(...stages.spans.map((span) => span.end));
  const soFar = now !== undefined && now < nightEnd;
  const deepSoFar = soFar
    ? stages.spans
        .filter((span) => span.stage === "deep" && span.start < now)
        .reduce((sum, span) => sum + Math.min(span.end, now) - span.start, 0)
    : 0;
  return (
    <InsightCard
      category="sleep"
      label={COPY.label.stages}
      headerAction={headerAction}
      headerMeta={
        headerProvenance && <ChartDataSource kind="synthetic" note={COPY.note.stages} />
      }
      sentence={
        soFar
          ? COPY.deepSleepSoFar(hoursMinutes(Math.round(deepSoFar)))
          : COPY.deepSleep(hoursMinutes(stages.minutes.deep), when)
      }
      bodyClassName={fillHeight ? "flex min-h-0 flex-1 flex-col" : undefined}
      interactive
    >
      <Hypnogram
        category="sleep"
        compact={fillHeight}
        fillHeight={fillHeight}
        label={COPY.label.stages}
        spans={stages.spans.map((span) => ({
          ...span,
          readout: `${stageWord(span.stage)} · ${hoursMinutes(Math.round(span.end - span.start))}`,
        }))}
        axis={[stages.bed, stages.wake]}
        duration={(minutes) => hoursMinutes(Math.round(minutes))}
        now={now}
      />
      {!headerProvenance && <Tag kind="synthetic" note={COPY.note.stages} />}
    </InsightCard>
  );
};

export const ScoreCard = ({
  score,
  gap,
  when,
  compact = false,
  headerProvenance = false,
}: Readonly<{
  score: SleepScore | null;
  gap: string | null;
  when: string;
  compact?: boolean;
  headerProvenance?: boolean;
}>) => {
  if (score === null) {
    return (
      <InsightCard
        category="sleep"
        label={COPY.label.score}
        state="empty"
        sentence={COPY.noScore(when)}
        emptyNote={gap ?? COPY.noData}
      >
        <ScoreRing
          category="sleep"
          compact={compact}
          state="empty"
          title={COPY.scoreTitle}
          band=""
          parts={[]}
        />
      </InsightCard>
    );
  }
  return (
    <InsightCard
      category="sleep"
      label={COPY.label.score}
      headerMeta={headerProvenance && <ChartDataSource kind="derived" />}
      sentence={
        compact ? COPY.scoreSummary(score.score, when) : COPY.score(score.score, when)
      }
      interactive
    >
      <ScoreRing
        category="sleep"
        compact={compact}
        label={COPY.label.score}
        title={COPY.scoreTitle}
        band={score.band}
        parts={score.parts.map((part) => ({
          ...part,
          readout: `${part.label} · ${part.value} of ${part.max}`,
        }))}
      />
      {!headerProvenance && <Tag kind="derived" />}
      <details className="text-muted-foreground mt-1 text-xs">
        <summary className="cursor-pointer">{COPY.howWorkedOut}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
          {score.parts.map((part) => (
            <li key={part.label}>
              {`${part.label} (${part.value} of ${part.max}): ${part.rule}`}
            </li>
          ))}
        </ul>
      </details>
    </InsightCard>
  );
};

export const HeartCard = ({
  hours,
  when,
  soFar = false,
  compact = false,
  pending = false,
  headerAction,
  headerProvenance = false,
}: Readonly<{
  hours: readonly HourRange[] | null;
  when: string;
  soFar?: boolean;
  compact?: boolean;
  pending?: boolean;
  headerAction?: ReactNode;
  headerProvenance?: boolean;
}>) => {
  const present = (hours ?? []).filter((hour) => hour !== null);
  if (hours === null || present.length === 0) {
    return (
      <InsightCard
        category="heart"
        label={COPY.label.heart}
        headerAction={headerAction}
        state="empty"
        sentence={soFar ? COPY.noHeartYet : COPY.noHeart(when)}
        emptyNote={pending ? COPY.waitingForReplay : COPY.noData}
      >
        <RangeBars
          category="heart"
          state="empty"
          buckets={[]}
          axis={["00:00", "24:00"]}
          showExtrema={!compact}
          height={compact ? 112 : undefined}
        />
      </InsightCard>
    );
  }
  const low = Math.min(...present.map((hour) => hour.min));
  const high = Math.max(...present.map((hour) => hour.max));
  return (
    <InsightCard
      category="heart"
      label={COPY.label.heart}
      headerAction={headerAction}
      headerMeta={
        headerProvenance && <ChartDataSource kind="derived" note={COPY.note.heart} />
      }
      sentence={
        soFar ? COPY.heartRangeSoFar(low, high) : COPY.heartRange(low, high, when)
      }
      interactive
    >
      {compact && (
        <p className="text-muted-foreground text-xs">
          {soFar ? `${COPY.replayRange}: ` : null}
          <span className="text-foreground font-mono font-bold tabular-nums">
            {formatNumber(low, 0)}–{formatNumber(high, 0)} bpm
          </span>
        </p>
      )}
      <RangeBars
        category="heart"
        label={COPY.label.heart}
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
        showExtrema={!compact}
        height={compact ? 112 : undefined}
      />
      {!headerProvenance && <Tag kind="derived" note={COPY.note.heart} />}
    </InsightCard>
  );
};

export const StepsCard = ({
  steps,
  when,
  soFar = false,
  showTotal = false,
  compact = false,
  pending = false,
  headerAction,
  headerProvenance = false,
}: Readonly<{
  steps: StepsDay | null;
  when: string;
  soFar?: boolean;
  showTotal?: boolean;
  compact?: boolean;
  pending?: boolean;
  headerAction?: ReactNode;
  headerProvenance?: boolean;
}>) => {
  if (steps === null) {
    return (
      <InsightCard
        category="steps"
        label={COPY.label.steps}
        headerAction={headerAction}
        state="empty"
        sentence={soFar ? COPY.noStepsYet : COPY.noSteps(when)}
        emptyNote={pending ? COPY.waitingForReplay : COPY.noData}
      >
        <CumulativeDay
          category="steps"
          state="empty"
          today={[]}
          average={[]}
          now={0}
          compact={compact}
        />
      </InsightCard>
    );
  }
  const total = formatNumber(steps.total, 0);
  const sentence =
    steps.usualByNow === null
      ? COPY.stepsNoUsual(total, when)
      : soFar
        ? COPY.stepsSoFar(total, steps.total >= steps.usualByNow)
        : COPY.steps(total, when, steps.total >= steps.usualByNow, steps.now === 1);
  return (
    <InsightCard
      category="steps"
      label={COPY.label.steps}
      headerAction={headerAction}
      headerMeta={
        headerProvenance && <ChartDataSource kind="derived" note={COPY.note.steps} />
      }
      sentence={sentence}
      interactive
    >
      {showTotal && <p className="font-mono text-xl font-bold tabular-nums">{total}</p>}
      <CumulativeDay
        category="steps"
        compact={compact}
        label={COPY.label.steps}
        today={steps.today.map((sample) => ({
          ...sample,
          readout: `${String(Math.round(sample.at * 24)).padStart(2, "0")}:00 · ${formatNumber(sample.value, 0)} steps`,
        }))}
        average={steps.usual ?? []}
        now={steps.now}
        axis={["00:00", "12:00", "24:00"]}
      />
      {!headerProvenance && <Tag kind="derived" note={COPY.note.steps} />}
    </InsightCard>
  );
};

/** A night's value against the person's usual, as the deck's pair of heroes. */
export const PairCard = ({
  label,
  name,
  unit,
  value,
  usual,
  when,
  todayLabel = COPY.lastNight,
  headerAction,
  headerProvenance = false,
}: Readonly<{
  label: string;
  name: string;
  unit: string;
  value: number | null;
  usual: number | null;
  when: string;
  /** The left value's label; "Last night" unless the value is another day's. */
  todayLabel?: string;
  headerAction?: ReactNode;
  headerProvenance?: boolean;
}>) => (
  <InsightCard
    category="heart"
    label={label}
    headerAction={headerAction}
    headerMeta={
      headerProvenance &&
      value !== null && <ChartDataSource kind="measured" note={COPY.note.nightlyShort} />
    }
    sentence={nightlySentence(name, unit, value, usual, when)}
    state={value === null ? "empty" : "default"}
    emptyNote={COPY.noData}
    bodyClassName={
      headerProvenance ? "flex flex-1 flex-col justify-center py-2" : undefined
    }
  >
    <ComparisonPair
      category="heart"
      label={label}
      state={value === null ? "empty" : "default"}
      emphasizePrimary={headerProvenance}
      today={{
        label: todayLabel,
        value: value === null ? EMPTY_VALUE : formatNumber(value, 0),
        unit,
      }}
      reference={{
        label: COPY.usual,
        value: usual === null ? EMPTY_VALUE : formatNumber(usual, 0),
        unit,
      }}
    />
    {!headerProvenance && <Tag kind="measured" note={COPY.note.nightlyShort} />}
  </InsightCard>
);

/** "Resting heart rate was 62 bpm on Monday night, 8 above your usual." */
export const nightlySentence = (
  name: string,
  unit: string,
  value: number | null,
  usual: number | null,
  when: string,
): string => {
  if (value === null) return COPY.noNightly(name, when);
  const lead = COPY.nightly(
    `${name[0]!.toUpperCase()}${name.slice(1)}`,
    formatNumber(value, 0),
    unit,
    when,
  );
  if (usual === null) return `${lead}${COPY.nightlyNoUsual}`;
  const gap = Math.round(value - usual);
  return gap === 0
    ? `${lead}${COPY.nightlySame}`
    : `${lead}${COPY.nightlyGap(Math.abs(gap), gap > 0)}`;
};

const Swatch = ({ className }: Readonly<{ className: string }>) => (
  <span
    aria-hidden="true"
    className={`inline-block size-3 shrink-0 rounded-[4px] ${className}`}
  />
);

/** The calendar's key, so a day's state is never colour alone. */
/** `category`: the same as the grid's, so the swatch matches the filled days. */
export const CalendarLegend = ({
  notShown = false,
  category = "heart",
}: Readonly<{ notShown?: boolean; category?: Category }>) => (
  <ul
    className={`${CARD_TWO_COLUMNS} text-muted-foreground mt-3 gap-x-4 gap-y-2 font-mono text-xs`}
  >
    <li className="flex items-center gap-1.5">
      <Swatch className={`${categoryTextClass(category)} bg-current`} />
      {COPY.legend.measured}
    </li>
    <li className="flex items-center gap-1.5">
      <Swatch className="bg-chart-track" />
      {COPY.legend.noData}
    </li>
    <li className="flex items-center gap-1.5">
      <Swatch className="border-foreground border-2" />
      {COPY.legend.selected}
    </li>
    {notShown ? (
      <li className="flex items-center gap-1.5">
        <Swatch className="border-chart-track border-2" />
        {COPY.legend.notShown}
      </li>
    ) : null}
  </ul>
);
