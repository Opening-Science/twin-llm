"use client";

import { X } from "lucide-react";
import { type ComponentProps, type ReactNode } from "react";

import {
  type HourRange,
  type NightStages,
  type StepsDay,
} from "@/packages/query-tools/replay/sleep-cards";

import { useReplaySnapshot } from "../../replay/replay-provider";
import { HeartCard, StagesCard, StepsCard } from "../../shared/kit-day-cards";
import { YOUR_DAY_COPY } from "../../twin-page-copy";

/**
 * Your Day's kit cards that follow the replay clock (#984): heart rate hour
 * by hour and steps against the usual, up to the time the replay shows. The
 * clock is Berk's replay (replay-provider); these cards only read it.
 */

/** How far through the day the replay is, 0 to 1. */
export const dayShare = (cursorMs: number, startMs: number, endMs: number): number =>
  endMs <= startMs
    ? 1
    : Math.min(1, Math.max(0, (cursorMs - startMs) / (endMs - startMs)));

/** The hours the replay has reached; later hours stay empty. */
export const hoursUpTo = (
  hours: readonly HourRange[] | null,
  share: number,
): readonly HourRange[] | null =>
  hours === null
    ? null
    : hours.map((hour, index) => (index < Math.ceil(share * 24) ? hour : null));

/** Steps up to the replay clock: the running total and the usual by that hour. */
export const stepsUpTo = (steps: StepsDay | null, share: number): StepsDay | null => {
  if (steps === null) return null;
  const now = Math.min(share, steps.now);
  const today = steps.today.filter((sample) => sample.at <= now + 1e-9);
  // Before the first hour has passed there is nothing to compare yet.
  if (today.length < 2) return null;
  const last = today.at(-1);
  const usualAt = steps.usual?.filter((sample) => sample.at <= now + 1e-9).at(-1);
  return {
    ...steps,
    today,
    total: last?.value ?? 0,
    usualByNow: steps.usual === null ? null : Math.round(usualAt?.value ?? 0),
    now: Math.max(now, 1 / 24),
  };
};

/** A kit card the chart picker can take away again, as it can Berk's charts. */
export const RemoveChartButton = ({
  label,
  onRemove,
}: Readonly<{ label: string; onRemove: () => void }>) => (
  <button
    type="button"
    className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring grid size-8 place-items-center rounded-md focus-visible:outline-2"
    aria-label={YOUR_DAY_COPY.chart.remove(label)}
    onClick={onRemove}
  >
    <X aria-hidden="true" className="size-4" />
  </button>
);

export const ClockHeartCard = ({
  hours,
  when,
  compact,
  headerAction,
}: Readonly<{
  hours: readonly HourRange[] | null;
  when: string;
  compact?: boolean;
  headerAction?: ReactNode;
}>) => {
  const { cursorMs, startMs, endMs } = useReplaySnapshot();
  const share = dayShare(cursorMs, startMs, endMs);
  return (
    <HeartCard
      hours={hoursUpTo(hours, share)}
      when={when}
      soFar={share < 1}
      compact={compact}
      pending={share < 1 && (hours?.some((hour) => hour !== null) ?? false)}
      headerAction={headerAction}
      headerProvenance
    />
  );
};

/** The replay time in minutes from going to sleep, the unit the night's spans use. */
export const minutesIntoNight = (cursorMs: number, stages: NightStages): number =>
  (cursorMs - Date.parse(stages.bedAt)) / 60_000;

/** Last night's stages up to the replay clock, so the night plays out with the day. */
export const ClockStagesCard = ({
  stages,
  ...card
}: Omit<ComponentProps<typeof StagesCard>, "now" | "headerProvenance">) => {
  const { cursorMs } = useReplaySnapshot();
  return (
    <StagesCard
      {...card}
      stages={stages}
      now={stages ? minutesIntoNight(cursorMs, stages) : undefined}
      headerProvenance
    />
  );
};

export const ClockStepsCard = ({
  steps,
  when,
  compact,
  headerAction,
}: Readonly<{
  steps: StepsDay | null;
  when: string;
  compact?: boolean;
  headerAction?: ReactNode;
}>) => {
  const { cursorMs, startMs, endMs } = useReplaySnapshot();
  const share = dayShare(cursorMs, startMs, endMs);
  return (
    <StepsCard
      steps={stepsUpTo(steps, share)}
      when={when}
      soFar={share < 1}
      showTotal
      compact={compact}
      pending={share < 1 && steps !== null}
      headerAction={headerAction}
      headerProvenance
    />
  );
};
