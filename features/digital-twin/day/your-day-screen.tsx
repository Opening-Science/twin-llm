"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import { type PopulationContext } from "@/packages/biomarkers/population";
import { type NightSummary } from "@/packages/query-tools/replay/nights";

import { TenDaysBoard, type RangeDayCards } from "../ten-days/ten-days-board";
import { YOUR_DAY_COPY } from "../twin-page-copy";
import { YourDayChartPicker } from "./charts/your-day-chart-picker";
import { type YourDayChartId } from "./charts/your-day-charts";
import { type YourDayKit } from "./data/your-day-kit";
import type { PersonalRangeSummary } from "./data/your-day-personal-range";
import { type RangeTimeline, type YourDayDemo } from "./data/your-day-replay-demo";
import { PersonalRangeBoard } from "./range/personal-range-board";
import {
  defaultRangeCharts,
  type PickDay,
  type PickerCatalog,
  rangePickerCatalog,
  type RangeCardsView,
  type RangeMetric,
} from "./range/range-metrics";
import {
  MAX_RANGE_DAYS,
  selectionDays,
  selectionSearch,
  type SelectionProblem,
  type TimeSelection,
} from "./time-selection";
import { loadReplayDay } from "./your-day-actions";
import { YourDayLayout } from "./your-day-layout";

const COPY = YOUR_DAY_COPY.range;
/** Short ranges load every day at once, so the whole timeline shows from the start. */
const PRELOAD_DAYS = 14;
const NO_METRICS: readonly RangeMetric[] = [];

export type RangeData =
  | Readonly<{
      kind: "demo";
      nights: readonly NightSummary[];
      cards: readonly RangeDayCards[];
      metrics: readonly RangeMetric[];
      /** The cards a demo range opens on. */
      defaults: readonly YourDayChartId[];
    }>
  | Readonly<{
      kind: "personal";
      /** Null when the range could not be read. */
      summary: PersonalRangeSummary | null;
    }>;

/**
 * Your Day with its date control wired to the URL (#866). A new day or range
 * goes through the server. A range's replay plays from its first day to its
 * last; each day's readings are fetched as play reaches it (all at once for
 * a short range), so a year is never read in one go. The 3D view lives in
 * the frame above, so none of this remounts it.
 */
export function YourDayScreen({
  selection,
  problem,
  rangeData,
  demoDays,
  demoIdentity,
  rangeTimeline,
  kit,
  personal = false,
  population,
  bodyNote,
  children,
}: Readonly<{
  selection: TimeSelection;
  problem: SelectionProblem | null;
  rangeData: RangeData | null;
  demoDays: readonly YourDayDemo[];
  demoIdentity: Pick<YourDayDemo["selection"], "subject_ref" | "time_zone">;
  /** What published ranges may depend on, for the organ effects (`YourDayLayout`). */
  population?: PopulationContext;
  /** Every range day's timeline events, when the page has them up front (the demo). */
  rangeTimeline?: RangeTimeline;
  kit?: Readonly<Record<string, YourDayKit>>;
  personal?: boolean;
  /** Said above the charts, where it is seen: e.g. your own day on the demo body. */
  bodyNote?: string;
  children?: ReactNode;
}>) {
  const router = useRouter();
  // Whose body the day plays on (?subject=) stays when the date changes.
  const subject = useSearchParams().get("subject");
  const [busy, startTransition] = useTransition();
  const [loaded, setLoaded] = useState<Readonly<Record<string, YourDayDemo>>>({});
  const asked = useRef(new Set<string>());
  // Null until a pick: each range then opens on its own default cards.
  const [picked, setPicked] = useState<readonly YourDayChartId[] | null>(null);
  const metrics =
    rangeData === null
      ? NO_METRICS
      : rangeData.kind === "demo"
        ? rangeData.metrics
        : (rangeData.summary?.metrics ?? NO_METRICS);
  const chartIds = useMemo(() => {
    const available = (
      picked ??
      (rangeData?.kind === "demo" ? rangeData.defaults : defaultRangeCharts(metrics))
    ).filter((id) => metrics.some((metric) => metric.id === id));
    return available;
  }, [metrics, picked, rangeData]);
  const removeChart = useCallback(
    (id: YourDayChartId) => setPicked(chartIds.filter((one) => one !== id)),
    [chartIds],
  );

  const days = useMemo(
    () => [
      ...demoDays,
      ...Object.values(loaded).filter(
        (one) =>
          !demoDays.some(({ selection: known }) => known.day === one.selection.day),
      ),
    ],
    [demoDays, loaded],
  );
  const rangeDays = useMemo(
    () => (selection.mode === "range" ? selectionDays(selection) : []),
    [selection],
  );

  const needDay = useCallback(
    (day: string) => {
      if (!rangeDays.includes(day) || asked.current.has(day)) return;
      if (demoDays.some(({ selection: known }) => known.day === day)) return;
      asked.current.add(day);
      void loadReplayDay(day)
        .then((result) => {
          if (!result.ok) {
            // Asked again when play next reaches the day.
            asked.current.delete(day);
            return;
          }
          const replay = result.replay;
          if (replay) setLoaded((known) => ({ ...known, [day]: replay }));
        })
        .catch(() => asked.current.delete(day));
    },
    [demoDays, rangeDays],
  );

  useEffect(() => {
    if (rangeDays.length <= PRELOAD_DAYS) for (const day of rangeDays) needDay(day);
  }, [needDay, rangeDays]);

  const change = (next: TimeSelection) =>
    startTransition(() =>
      router.push(`?${selectionSearch(next, subject)}`, { scroll: false }),
    );

  const renderRange = useCallback(
    (day: string, pickDay: PickDay, view: RangeCardsView) =>
      rangeData === null || selection.mode !== "range" ? null : rangeData.kind ===
        "demo" ? (
        <TenDaysBoard
          nights={rangeData.nights}
          cards={rangeData.cards}
          metrics={rangeData.metrics}
          chartIds={view.chartIds}
          onRemove={view.removable ? removeChart : undefined}
          cardAction={view.cardAction}
          emptyText={view.emptyText}
          currentDay={day}
          onPickDay={pickDay}
        />
      ) : (
        <PersonalRangeBoard
          days={rangeDays}
          summary={rangeData.summary}
          chartIds={view.chartIds}
          onRemove={view.removable ? removeChart : undefined}
          cardAction={view.cardAction}
          emptyText={view.emptyText}
          currentDay={day}
          onPickDay={pickDay}
        />
      ),
    [rangeData, rangeDays, removeChart, selection.mode],
  );

  return (
    <YourDayLayout
      initialDate={selection.mode === "day" ? selection.day : selection.start}
      timeSelection={selection}
      onSelectionChange={change}
      demoDays={days}
      demoIdentity={demoIdentity}
      kit={kit}
      personal={personal}
      population={population}
      busy={busy}
      renderRange={renderRange}
      rangeChartIds={chartIds}
      rangeMetrics={metrics}
      rangeTimeline={rangeTimeline}
      rangeTools={(dayCatalog: PickerCatalog) => (
        <YourDayChartPicker
          catalog={rangePickerCatalog(metrics, dayCatalog)}
          active={chartIds}
          onApply={setPicked}
        />
      )}
      onDayNeeded={needDay}
      notice={
        problem === null && bodyNote === undefined ? null : (
          <>
            {bodyNote === undefined ? null : (
              <p className="text-muted-foreground text-sm">{bodyNote}</p>
            )}
            {problem === null ? null : (
              <p role="alert" className="text-muted-foreground text-sm">
                {problem === "too-long" ? COPY.tooLong(MAX_RANGE_DAYS) : COPY.invalid}
              </p>
            )}
          </>
        )
      }
    >
      {children}
    </YourDayLayout>
  );
}
