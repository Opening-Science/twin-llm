"use client";

import Link from "next/link";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import {
  EMPTY_VALUE,
  formatDate,
  formatMeasure,
  formatNumber,
} from "@/infrastructure/format-measure";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";
import { type NightSummary } from "@/packages/query-tools/replay/nights";
import { ZONE_IDS } from "@/packages/query-tools/replay/zones";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { TenDaysChart } from "./ten-days-chart";
import { TenDaysDayStrip } from "./ten-days-day-strip";
import { openDayHref } from "./ten-days-links";
import { type NightSpan, nightsTitle, type RangeChoice } from "./ten-days-range";
import { TenDaysRangeControl } from "./ten-days-range-control";
import {
  COMPACT_ABOVE_NIGHTS,
  compactDayLabel,
  type DetailLine,
  isFlagged,
  nightDetail,
  stepIndex,
  tenDayColumns,
  type TenDayColumn,
} from "./ten-days-model";
import { type DayStrip } from "./ten-days-strip";

/**
 * Your 10-Days (#866): a row of nights, a chart of resting heart rate and
 * HRV across them, and the selected night's values. The row is the one
 * control: a click or the arrow keys pick a night, and the chart and card
 * follow. Every value says whether it was measured or derived.
 */

const COPY = YOUR_TEN_DAYS_COPY;

const ProvenanceTag = ({
  provenance,
}: Readonly<{ provenance: DetailLine["provenance"] }>) =>
  provenance === null ? null : (
    <span className="provenance-tag" data-provenance={provenance}>
      {provenance === "measured" ? COPY.measured : COPY.derived}
    </span>
  );

const DayRow = ({
  columns,
  selected,
  onSelect,
}: Readonly<{
  columns: readonly TenDayColumn[];
  selected: number;
  onSelect: (index: number) => void;
}>) => {
  const compact = columns.length > COMPACT_ABOVE_NIGHTS;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const row = useRef<HTMLDivElement>(null);
  // On a narrow screen the row scrolls sideways: keep the selected night in view.
  useEffect(() => {
    const box = row.current;
    const button = buttons.current[selected];
    if (!box || !button) return;
    box.scrollLeft = button.offsetLeft - (box.clientWidth - button.offsetWidth) / 2;
  }, [selected]);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = stepIndex(event.key, selected, columns.length);
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    buttons.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={COPY.days}
      aria-describedby="ten-days-hint"
      className="ten-days-row"
      data-compact={compact || undefined}
      ref={row}
    >
      {columns.map((column, index) => (
        <button
          key={column.day}
          data-compact={compact || undefined}
          aria-label={compact ? compactDayLabel(column) : undefined}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          type="button"
          role="radio"
          aria-checked={index === selected}
          tabIndex={index === selected ? 0 : -1}
          className="ten-days-day"
          onClick={() => onSelect(index)}
          onKeyDown={onKeyDown}
        >
          {compact ? (
            <>
              <span className="text-muted-foreground text-xs" aria-hidden="true">
                {column.weekday.slice(0, 2)}
              </span>
              <span className="font-mono text-sm tabular-nums" aria-hidden="true">
                {column.dayOfMonth}
              </span>
              {isFlagged(column.status) ? (
                <span className="ten-days-flag" aria-hidden="true" />
              ) : null}
            </>
          ) : (
            <>
              <span className="text-muted-foreground text-xs">
                {column.weekday} {column.dayOfMonth}
              </span>
              <span className="font-mono text-sm tabular-nums">
                {column.resting === null
                  ? EMPTY_VALUE
                  : `${formatNumber(column.resting, 0)} bpm`}
              </span>
            </>
          )}
        </button>
      ))}
      <p id="ten-days-hint" className="sr-only">
        {COPY.daysHint}
      </p>
    </div>
  );
};

const ZoneLine = ({ strip }: Readonly<{ strip: DayStrip }>) => (
  <div className="col-span-full">
    <dt className="text-muted-foreground text-xs">{COPY.zones}</dt>
    {strip.zones.state === "available" ? (
      <dd className="ten-days-value">
        <span className="font-mono text-sm tabular-nums">
          {ZONE_IDS.map((id) =>
            strip.zones.state === "available"
              ? `${COPY.zoneNames[id]} ${formatMeasure("sleepMinutes", strip.zones.minutes[id])}`
              : "",
          ).join(" · ")}
        </span>
        <ProvenanceTag provenance="derived" />
        <span className="provenance-tag" data-provenance="derived">
          {COPY.estimate}
        </span>
      </dd>
    ) : (
      <>
        <dd className="font-mono text-sm">{EMPTY_VALUE}</dd>
        <dd className="text-muted-foreground text-xs">{strip.zones.text}</dd>
      </>
    )}
  </div>
);

/** The rules behind the derived values, folded away so the card stays short. */
const HowWorkedOut = ({
  lines,
  strip,
}: Readonly<{ lines: readonly DetailLine[]; strip: DayStrip }>) => (
  <details className="text-muted-foreground text-xs">
    <summary className="cursor-pointer">{COPY.howWorkedOut}</summary>
    <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
      {lines.flatMap((line) =>
        line.rule === null
          ? []
          : [<li key={line.label}>{`${line.label}: ${line.rule}`}</li>],
      )}
      {strip.zones.state === "available" ? (
        <li>{`${COPY.zones}: ${strip.zones.maxText} ${strip.zones.rule}`}</li>
      ) : null}
      <li>{`${COPY.stripTitle}: ${COPY.stripGapNote}`}</li>
    </ul>
  </details>
);

const NightCard = ({
  night,
  strip,
  canOpen,
}: Readonly<{ night: NightSummary; strip: DayStrip; canOpen: boolean }>) => {
  const detail = nightDetail(night);
  return (
    <section className="surface flex flex-col gap-4 px-5 py-5">
      <p className="sr-only" aria-live="polite">
        {detail.title}: {detail.status.words}. {detail.sentence}
      </p>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-medium">{detail.title}</h3>
        <StatusBadge tone={detail.status.tone}>{detail.status.words}</StatusBadge>
      </div>
      {canOpen ? (
        <Link href={openDayHref(night.day)} className="quiet-link -mt-2 self-start">
          {COPY.openDay} <span aria-hidden="true">→</span>
        </Link>
      ) : null}
      <div className="flex flex-col gap-1">
        <p className="text-sm">{detail.sentence}</p>
        {detail.status.note === null ? null : (
          <p className="text-muted-foreground text-xs">{detail.status.note}</p>
        )}
      </div>
      <dl className="ten-days-lines">
        {detail.lines.map((line) => (
          <div key={line.label}>
            <dt className="text-muted-foreground text-xs">{line.label}</dt>
            <dd className="ten-days-value">
              <span className="font-mono text-sm tabular-nums">{line.value}</span>
              <ProvenanceTag provenance={line.provenance} />
            </dd>
            {line.note === null ? null : (
              <dd className="text-muted-foreground text-xs">{line.note}</dd>
            )}
          </div>
        ))}
        <ZoneLine strip={strip} />
      </dl>
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-medium">{COPY.stripTitle}</h4>
        <TenDaysDayStrip strip={strip} />
      </div>
      <p className="text-muted-foreground text-xs">
        {detail.availability} {COPY.sources}: {detail.sources}.
      </p>
      <HowWorkedOut lines={detail.lines} strip={strip} />
    </section>
  );
};

const ChartTable = ({
  columns,
  title,
}: Readonly<{ columns: readonly TenDayColumn[]; title: string }>) => (
  <table className="sr-only">
    <caption>{COPY.tableCaption(title)}</caption>
    <thead>
      <tr>
        <th scope="col">{COPY.date}</th>
        <th scope="col">{COPY.resting}</th>
        <th scope="col">{COPY.hrv}</th>
      </tr>
    </thead>
    <tbody>
      {columns.map((column) => (
        <tr key={column.day}>
          <th scope="row">{formatDate(column.day, "weekday")}</th>
          <td>
            {column.resting === null
              ? EMPTY_VALUE
              : `${formatNumber(column.resting, 0)} bpm`}
          </td>
          <td>
            {column.hrv === null ? EMPTY_VALUE : `${formatNumber(column.hrv, 0)} ms`}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** Nights with a resting heart rate or HRV on record. */
const measuredCount = (columns: readonly TenDayColumn[]): number =>
  columns.filter((column) => column.resting !== null || column.hrv !== null).length;

export const TenDaysView = ({
  nights,
  strips,
  initialDay,
  choice,
  span,
  openable,
}: Readonly<{
  nights: readonly NightSummary[];
  strips: readonly DayStrip[];
  initialDay?: string;
  choice: RangeChoice;
  span: NightSpan;
  /** The nights Your Day can open; the others have nightly values only. */
  openable: readonly string[];
}>) => {
  const columns = tenDayColumns(nights);
  const title = nightsTitle(columns.length);
  const start = Math.max(
    0,
    columns.findIndex((column) => column.day === initialDay),
  );
  const [selected, setSelected] = useState(start);
  const night = nights[selected];
  const strip = strips[selected];
  const first = columns[0];
  const last = columns.at(-1);
  if (
    night === undefined ||
    strip === undefined ||
    first === undefined ||
    last === undefined
  )
    return null;
  return (
    <section className="page-stack mt-6 min-w-0" aria-labelledby="ten-days-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="ten-days-title" className="font-display text-2xl tracking-tight">
            {title}
          </h2>
          <p className="text-muted-foreground text-sm">
            {COPY.range(formatDate(first.day, "short"), formatDate(last.day, "long"))}
          </p>
        </div>
        {night.notice === null ? null : (
          <StatusBadge tone="neutral">{COPY.synthetic}</StatusBadge>
        )}
      </div>
      <TenDaysRangeControl
        choice={choice}
        span={span}
        days={columns.map((column) => column.day)}
      />
      <DayRow columns={columns} selected={selected} onSelect={setSelected} />
      <div className="ten-days-grid">
        <section className="surface flex flex-col gap-3 px-5 py-5">
          <div>
            <h3 className="text-base font-medium">{COPY.chartTitle}</h3>
            <p className="text-sm">
              {COPY.measuredNights(measuredCount(columns), columns.length)}
            </p>
            <p className="text-muted-foreground text-xs">{COPY.chartNote}</p>
          </div>
          <TenDaysChart columns={columns} selected={selected} />
          <ChartTable columns={columns} title={title} />
        </section>
        <NightCard night={night} strip={strip} canOpen={openable.includes(night.day)} />
      </div>
      {night.notice === null ? null : (
        <p className="text-muted-foreground text-xs">{night.notice}</p>
      )}
    </section>
  );
};
