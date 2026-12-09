"use client";

import { type ReactNode } from "react";

import {
  categoryTextClass,
  ComparisonPair,
  CumulativeDay,
  Hypnogram,
  hoursMinutes,
  InsightCard,
  RangeBars,
  ScoreRing,
} from "@/infrastructure/charts/kit";
import { EMPTY_VALUE, formatNumber } from "@/infrastructure/format-measure";
import {
  type HourRange,
  type NightStages,
  type SleepScore,
  type StepsDay,
} from "@/packages/query-tools/replay/sleep-cards";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";

/**
 * The kit cards Your 10-Days and Your Day share (#866, #984): a night's
 * stages and sleep score, a day's heart rate hour by hour and its steps
 * against the usual, and a value against its usual. One copy for both
 * pages; each page passes the numbers and the words for when.
 */

const COPY = YOUR_TEN_DAYS_COPY;

const TAG_WORD = {
  measured: COPY.measured,
  derived: COPY.derived,
  synthetic: COPY.syntheticTag,
  entered: COPY.enteredTag,
} as const;

/** Where a card's numbers come from: Measured, Derived or Synthetic, never colour alone. */
export const Tag = ({
  kind,
  note,
}: Readonly<{ kind: keyof typeof TAG_WORD; note?: ReactNode }>) => (
  <p className="text-muted-foreground flex items-center gap-2 text-xs">
    <span className="provenance-tag" data-provenance={kind}>
      {TAG_WORD[kind]}
    </span>
    {note}
  </p>
);

const stageWord = (stage: string): string =>
  stage === "rem" ? "REM" : `${stage[0]!.toUpperCase()}${stage.slice(1)}`;

export const StagesCard = ({
  stages,
  when,
}: Readonly<{ stages: NightStages | null; when: string }>) => {
  if (stages === null) {
    return (
      <InsightCard
        category="sleep"
        label={COPY.label.stages}
        state="empty"
        sentence={COPY.noSleep(when)}
        emptyNote={COPY.noData}
      >
        <Hypnogram category="sleep" state="empty" />
      </InsightCard>
    );
  }
  return (
    <InsightCard
      category="sleep"
      label={COPY.label.stages}
      sentence={COPY.deepSleep(hoursMinutes(stages.minutes.deep), when)}
      interactive
    >
      <Hypnogram
        category="sleep"
        label={COPY.label.stages}
        spans={stages.spans.map((span) => ({
          ...span,
          readout: `${stageWord(span.stage)} · ${hoursMinutes(Math.round(span.end - span.start))}`,
        }))}
        axis={[stages.bed, stages.wake]}
        duration={(minutes) => hoursMinutes(Math.round(minutes))}
      />
      <Tag kind="synthetic" note={COPY.note.stages} />
    </InsightCard>
  );
};

export const ScoreCard = ({
  score,
  gap,
  when,
}: Readonly<{ score: SleepScore | null; gap: string | null; when: string }>) => {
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
      sentence={COPY.score(score.score, when)}
      interactive
    >
      <ScoreRing
        category="sleep"
        label={COPY.label.score}
        title={COPY.scoreTitle}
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
  height,
}: Readonly<{
  hours: readonly HourRange[] | null;
  when: string;
  soFar?: boolean;
  /** A taller chart for a card with room to spare. */
  height?: number;
}>) => {
  const present = (hours ?? []).filter((hour) => hour !== null);
  if (hours === null || present.length === 0) {
    return (
      <InsightCard
        category="heart"
        label={COPY.label.heart}
        state="empty"
        sentence={soFar ? COPY.noHeartYet : COPY.noHeart(when)}
        emptyNote={COPY.noData}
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
      label={COPY.label.heart}
      sentence={
        soFar ? COPY.heartRangeSoFar(low, high) : COPY.heartRange(low, high, when)
      }
      interactive
    >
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
        height={height}
      />
      <Tag kind="derived" note={COPY.note.heart} />
    </InsightCard>
  );
};

export const StepsCard = ({
  steps,
  when,
  soFar = false,
}: Readonly<{ steps: StepsDay | null; when: string; soFar?: boolean }>) => {
  if (steps === null) {
    return (
      <InsightCard
        category="steps"
        label={COPY.label.steps}
        state="empty"
        sentence={soFar ? COPY.noStepsYet : COPY.noSteps(when)}
        emptyNote={COPY.noData}
      >
        <CumulativeDay category="steps" state="empty" today={[]} average={[]} now={0} />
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
      sentence={sentence}
      interactive
    >
      <CumulativeDay
        category="steps"
        label={COPY.label.steps}
        today={steps.today.map((sample) => ({
          ...sample,
          readout: `${String(Math.round(sample.at * 24)).padStart(2, "0")}:00 · ${formatNumber(sample.value, 0)} steps`,
        }))}
        average={steps.usual ?? []}
        now={steps.now}
        axis={["00:00", "12:00", "24:00"]}
      />
      <Tag kind="derived" note={COPY.note.steps} />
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
}: Readonly<{
  label: string;
  name: string;
  unit: string;
  value: number | null;
  usual: number | null;
  when: string;
  /** The left value's label; "Last night" unless the value is another day's. */
  todayLabel?: string;
}>) => (
  <InsightCard
    category="heart"
    label={label}
    sentence={nightlySentence(name, unit, value, usual, when)}
    state={value === null ? "empty" : "default"}
    emptyNote={COPY.noData}
  >
    <ComparisonPair
      category="heart"
      label={label}
      state={value === null ? "empty" : "default"}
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
    <Tag kind="measured" note={COPY.note.nightlyShort} />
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
export const CalendarLegend = ({
  notShown = false,
}: Readonly<{ notShown?: boolean }>) => (
  <ul className="text-muted-foreground mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs">
    <li className="flex items-center gap-1.5">
      <Swatch className={`${categoryTextClass("heart")} bg-current`} />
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
