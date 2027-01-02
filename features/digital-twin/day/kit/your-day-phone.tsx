"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";

import { categoryTextClass, type Category, Sparkline } from "@/infrastructure/charts/kit";
import { EMPTY_VALUE, formatDate, formatNumber } from "@/infrastructure/format-measure";
import { BottomSheet } from "@/infrastructure/ui-kit/bottom-sheet";
import { readingInSeriesAt, seriesOf } from "@/packages/query-tools/replay/at-time";
import { isAvailable } from "@/packages/query-tools/replay/items";

import { useReplaySnapshot } from "../../replay/replay-provider";
import { ScoreCard } from "../../shared/kit-day-cards";
import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../../twin-page-copy";
import {
  SLEEP_CHART_ID,
  type YourDayChartData,
  type YourDayChartDefinition,
} from "../charts/your-day-charts";
import { yourDayCategory } from "../charts/your-day-category";
import { type YourDayKit } from "../data/your-day-kit";
import { ClockStagesCard, dayShare, hoursUpTo, stepsUpTo } from "./your-day-kit-cards";

/**
 * Your Day on a phone (#984): after the body and the replay, one lead card
 * (last night's sleep score, with the stages a tap away) and every other
 * measure as one compact row: its name, one number at the replay clock and a
 * tiny line. A tap on a row opens the same full kit card as on desktop, in a
 * sheet. Desktop does not use any of this.
 */

const COPY = YOUR_DAY_COPY.phone;
const TEN = YOUR_TEN_DAYS_COPY;

type Row = Readonly<{
  id: string;
  label: string;
  category: Category;
  value: string;
  spark: readonly (number | null)[];
  card: ReactNode;
}>;

const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

const whole = (value: number): string =>
  formatNumber(value, Number.isInteger(value) ? 0 : 1);

/** A Berk chart's number at the replay clock, in its own unit; "No data" without one. */
const chartRow = (
  chart: YourDayChartDefinition,
  data: YourDayChartData | null,
  cursorMs: number,
): Pick<Row, "value" | "spark"> => {
  if (!data || !chart.selector) return { value: TEN.noData, spark: [] };
  const series = seriesOf(data.day, chart.selector);
  const now = readingInSeriesAt(series, cursorMs);
  const scale = chart.view.scale;
  const shown = series
    .filter(isAvailable)
    .filter((reading) => Date.parse(reading.at) <= cursorMs)
    .map((reading) => reading.value * scale);
  return {
    value:
      now.state === "available"
        ? `${whole(now.reading.value * scale)} ${chart.view.label}`
        : TEN.noData,
    spark: shown.filter(
      (_, index) => index % Math.max(1, Math.ceil(shown.length / 24)) === 0,
    ),
  };
};

const RowButton = ({ row, onOpen }: Readonly<{ row: Row; onOpen: () => void }>) => (
  <li>
    <button type="button" className="compact-row" onClick={onOpen}>
      <span
        aria-hidden="true"
        className={`inline-block size-2.5 shrink-0 rounded-full bg-current ${categoryTextClass(row.category)}`}
      />
      <span className="min-w-0 flex-1 text-sm">{row.label}</span>
      <span className="font-mono text-sm tabular-nums">{row.value}</span>
      <Sparkline category={row.category} values={row.spark} />
      <ChevronRight
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
      />
    </button>
  </li>
);

export const YourDayPhone = ({
  today,
  kit,
  days,
  chartIds,
  chartById,
  data,
  card,
  picker,
  sleepAnatomy,
}: Readonly<{
  today: YourDayKit | undefined;
  kit: Readonly<Record<string, YourDayKit>>;
  /** The demo days in order, for the nightly lines. */
  days: readonly string[];
  chartIds: readonly string[];
  chartById: ReadonlyMap<string, YourDayChartDefinition>;
  data: YourDayChartData | null;
  /** The full card for a chart, as the desktop grid draws it. */
  card: (id: string) => ReactNode;
  /** Add biomarkers, under the rows on a phone. */
  picker: ReactNode;
  sleepAnatomy?: ReactNode;
}>) => {
  const { cursorMs, startMs, endMs } = useReplaySnapshot();
  const [open, setOpen] = useState<string | null>(null);
  const share = dayShare(cursorMs, startMs, endMs);
  const nightly = (key: "resting" | "hrv") =>
    days.map((day) => kit[day]?.[key].value ?? null);
  const hours = hoursUpTo(today?.hours ?? null, share);
  const steps = stepsUpTo(today?.steps ?? null, share);
  const presentHours = (hours ?? []).filter((hour) => hour !== null);
  const sleep = chartIds.includes(SLEEP_CHART_ID);
  const rows: readonly Row[] = chartIds.flatMap((id): Row[] => {
    const chart = chartById.get(id);
    if (!chart || id === SLEEP_CHART_ID) return [];
    const label =
      id === "hrv_rmssd"
        ? TEN.label.hrv
        : id === "resting_heart_rate"
          ? TEN.label.resting
          : chart.label;
    const base = { id, label, card: card(id) };
    if (id === "resting_heart_rate" || id === "hrv_rmssd") {
      const key = id === "resting_heart_rate" ? "resting" : "hrv";
      const value = today?.[key].value ?? null;
      return [
        {
          ...base,
          category: "heart",
          value:
            value === null
              ? TEN.noData
              : `${whole(value)} ${key === "resting" ? "bpm" : "ms"}`,
          spark: nightly(key),
        },
      ];
    }
    if (id === "heart_rate") {
      return [
        {
          ...base,
          category: "heart",
          value:
            presentHours.length === 0
              ? TEN.noData
              : `${Math.min(...presentHours.map((hour) => hour.min))}–${Math.max(...presentHours.map((hour) => hour.max))} bpm`,
          spark: (hours ?? []).map((hour) => hour?.max ?? null),
        },
      ];
    }
    if (id === "steps") {
      return [
        {
          ...base,
          category: "steps",
          value: steps === null ? TEN.noData : formatNumber(steps.total, 0),
          spark: steps?.today.map((sample) => sample.value) ?? [],
        },
      ];
    }
    return [
      { ...base, category: yourDayCategory(chart), ...chartRow(chart, data, cursorMs) },
    ];
  });
  const openRow = rows.find((row) => row.id === open);
  return (
    <div className="your-day-phone-charts flex flex-col gap-4 sm:hidden">
      {sleep ? (
        <div className="flex flex-col gap-2">
          <ScoreCard
            headerProvenance
            score={today?.score ?? null}
            gap={today?.scoreGap ?? null}
            when={TEN.lastNightWords}
          />
          {sleepAnatomy}
          <button
            type="button"
            className="quiet-link self-start"
            onClick={() => setOpen("stages")}
          >
            {COPY.seeStages} <span aria-hidden="true">→</span>
          </button>
        </div>
      ) : null}
      <ul aria-label={COPY.rows} className="surface compact-rows">
        {rows.map((row) => (
          <RowButton key={row.id} row={row} onOpen={() => setOpen(row.id)} />
        ))}
      </ul>
      <div className="self-start">{picker}</div>
      <BottomSheet
        open={open !== null}
        onClose={() => setOpen(null)}
        label={open === "stages" ? TEN.label.stages : (openRow?.label ?? "")}
        closeLabel={COPY.close}
      >
        {open === "stages" ? (
          <ClockStagesCard stages={today?.stages ?? null} when={TEN.lastNightWords} />
        ) : (
          openRow?.card
        )}
      </BottomSheet>
    </div>
  );
};

/** The day as a chip on a phone; a tap opens the calendar in a sheet. */
export const DateChip = ({
  day,
  calendar,
}: Readonly<{ day: string; calendar: (close: () => void) => ReactNode }>) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="sm:hidden">
      <button
        type="button"
        className="border-input bg-card hover:bg-muted inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {shortDay(day) || EMPTY_VALUE}
        <ChevronDown aria-hidden="true" className="size-4" />
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        label={YOUR_DAY_COPY.calendar}
        closeLabel={COPY.close}
      >
        {calendar(() => setOpen(false))}
      </BottomSheet>
    </div>
  );
};
