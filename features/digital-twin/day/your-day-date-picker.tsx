"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { DayPicker } from "react-day-picker";

import { addDays } from "@/features/wearables/local-clock";
import { formatDate, formatWeekday, isoLocalDate } from "@/infrastructure/format-measure";
import { cn } from "@/infrastructure/ui";
import { ChevronIcon } from "@/infrastructure/ui-kit/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";
import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";
import { useReducedMotion } from "@/infrastructure/ui-kit/use-reduced-motion";

import { YOUR_DAY_COPY } from "../twin-page-copy";
import {
  dayCount,
  lastDayOf,
  MAX_RANGE_DAYS,
  matchingPreset,
  presetRange,
  RANGE_PRESETS,
  rangeOf,
  type TimeSelection,
} from "./time-selection";

const COPY = YOUR_DAY_COPY.picker;
const localDate = (day: string) => new Date(`${day}T12:00:00`);
const subscribe = () => () => undefined;
const serverToday = () => null;
const ARROW_CLASS = "grid size-8 shrink-0 place-items-center rounded-md hover:bg-muted";
const MONTH_ARROW_CLASS = `${ARROW_CLASS} bg-muted hover:bg-accent/70`;

function Arrow({
  direction,
  label,
  onClick,
  disabled = false,
}: Readonly<{
  direction: -1 | 1;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}>) {
  return (
    <button
      type="button"
      aria-label={label}
      className={ARROW_CLASS}
      disabled={disabled}
      onClick={onClick}
    >
      <ChevronIcon className={cn("size-4", direction === -1 && "rotate-180")} />
    </button>
  );
}

type Draft = Readonly<{ from?: string; to?: string }>;

const DAY_CLASS_NAMES = {
  root: "rdp-root",
  months: "w-full",
  month: "w-full",
  month_caption: "mb-1.5 flex h-8 items-center pr-[4.75rem] text-sm font-medium",
  nav: "absolute top-0 right-0 flex gap-1",
  button_previous: MONTH_ARROW_CLASS,
  button_next: MONTH_ARROW_CLASS,
  month_grid: "w-full table-fixed border-collapse text-center",
  weekday: "text-muted-foreground py-1 text-xs font-normal",
  weeks: "[&>tr:last-child>td]:pb-0",
  day: "group px-0.5 pb-1 last:pr-0 first:pl-0",
  day_button: cn(
    "hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:min-w-0 min-h-8 w-full rounded-md border border-transparent text-xs",
    "group-data-outside:text-muted-foreground",
    "group-[[data-today]:not([data-selected])]:border-input",
    "group-data-selected:bg-foreground group-data-selected:text-background",
    "group-data-selected:font-medium group-data-selected:hover:bg-foreground/90",
    // The days between the ends of a range are marked, the ends filled.
    "group-[.rdp-range-middle]:bg-muted! group-[.rdp-range-middle]:text-foreground!",
    "group-[.rdp-range-middle]:font-normal! group-[.rdp-range-middle]:hover:bg-accent/70!",
  ),
  range_middle: "rdp-range-middle",
} as const;

const chevron = ({ orientation }: Readonly<{ orientation?: string }>) => (
  <ChevronIcon className={cn("size-4", orientation === "left" && "rotate-180")} />
);

/**
 * The date control of Your Day: one day with arrows to step, or a range of
 * up to a year. A day applies at once; a range is drafted in the calendar
 * and applied, or taken from a preset that ends on the day (or the range's
 * last day) shown.
 *
 * The calendar opens in the shared popover (docs/design-system.md, Popups):
 * drawn above the page, kept inside the window, closed with Escape or a click
 * outside, and focus goes back to the date when it closes.
 */
export function YourDayDatePicker({
  selection,
  onSelect,
}: Readonly<{
  selection: TimeSelection;
  onSelect: (next: TimeSelection) => void;
}>) {
  const reducedMotion = useReducedMotion();
  const today = useSyncExternalStore(subscribe, isoLocalDate, serverToday);
  const [isOpen, setOpen] = useState(false);
  // The day shown, or a range's last day: where presets end and the calendar opens.
  const anchor = lastDayOf(selection);
  const [mode, setMode] = useState<TimeSelection["mode"]>(selection.mode);
  const [draft, setDraft] = useState<Draft>({});
  const statusId = useId();

  const openChange = (next: boolean) => {
    if (next) {
      setMode(selection.mode);
      setDraft(
        selection.mode === "range" ? { from: selection.start, to: selection.end } : {},
      );
    }
    setOpen(next);
  };
  // The popover hands focus back to the date button as it closes.
  const close = () => setOpen(false);
  const choose = (next: TimeSelection) => {
    onSelect(next);
    close();
  };
  const step = (days: number) => {
    onSelect({ mode: "day", day: addDays(anchor, days) });
    setOpen(false);
  };
  const drafted =
    draft.from !== undefined && draft.to !== undefined
      ? rangeOf(draft.from, draft.to)
      : null;
  const chosenPreset = matchingPreset(
    drafted === null || drafted === "too-long" ? null : drafted,
  );
  const draftStatus =
    draft.from === undefined
      ? COPY.rangeHint
      : drafted === null
        ? COPY.pickLast
        : drafted === "too-long"
          ? COPY.tooLong(MAX_RANGE_DAYS)
          : drafted.mode === "day"
            ? formatDate(drafted.day)
            : `${COPY.rangeTitle(formatDate(drafted.start, "short"), formatDate(drafted.end, "short"))} · ${COPY.dayCount(dayCount(drafted.start, drafted.end))}`;
  const isRange = selection.mode === "range";
  const label = isRange
    ? `${COPY.rangeTitle(formatDate(selection.start, "short"), formatDate(selection.end, "short"))} · ${COPY.dayCount(dayCount(selection.start, selection.end))}`
    : `${formatWeekday(new Date(`${anchor}T12:00:00`))} ${formatDate(anchor, "short")}`;

  return (
    <Popover open={isOpen} onOpenChange={openChange}>
      <div
        role="group"
        aria-label={COPY.group}
        className="twin-day-date-picker text-foreground w-60 min-w-0"
      >
        <div className="border-input bg-card flex items-center rounded-[10px] border p-0.5">
          {!isRange && (
            <Arrow direction={-1} label={COPY.previousDay} onClick={() => step(-1)} />
          )}
          <PopoverTrigger asChild>
            <button
              type="button"
              className="hover:bg-muted min-h-8 min-w-0 flex-1 truncate rounded-md px-1 text-xs font-medium pointer-coarse:min-h-11"
              aria-live="polite"
            >
              <span className="sr-only">
                {isRange ? COPY.currentRange : COPY.current}
              </span>
              {label}
              {/* A phone has no room for the year; it stays for screen readers. */}
              {!isRange && <span className="max-sm:sr-only"> {anchor.slice(0, 4)}</span>}
            </button>
          </PopoverTrigger>
          {!isRange && (
            <Arrow direction={1} label={COPY.nextDay} onClick={() => step(1)} />
          )}
        </div>
        <PopoverContent
          aria-label={COPY.dialog}
          align="center"
          collisionPadding={16}
          className="twin-day-date-popover shadow-float max-h-[min(var(--radix-popover-content-available-height),36rem)] w-[min(19rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 pointer-coarse:w-[min(22rem,calc(100vw-2rem))]"
        >
          <SegmentedControl
            label={COPY.mode}
            size="sm"
            className="mb-2 w-full [&>button]:flex-1"
            options={[
              { value: "day", label: COPY.dayMode },
              { value: "range", label: COPY.rangeMode },
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === "day" ? (
            <>
              <DayPicker
                mode="single"
                required
                autoFocus
                animate={!reducedMotion}
                weekStartsOn={1}
                fixedWeeks
                showOutsideDays
                navLayout="after"
                defaultMonth={localDate(anchor)}
                selected={selection.mode === "day" ? localDate(anchor) : undefined}
                today={today ? localDate(today) : undefined}
                onSelect={(day) => choose({ mode: "day", day: isoLocalDate(day) })}
                formatters={{ formatWeekdayName: formatWeekday }}
                components={{ Chevron: chevron }}
                classNames={DAY_CLASS_NAMES}
              />
              <div className="border-border mt-2 flex items-center justify-between gap-2 border-t pt-2">
                <div>
                  <p className="text-muted-foreground text-xs">{COPY.selected}</p>
                  <p className="mt-0.5 text-xs font-medium">{formatDate(anchor)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => choose({ mode: "day", day: isoLocalDate() })}
                  className="border-input hover:bg-muted min-h-8 rounded-md border px-3 text-xs font-medium pointer-coarse:min-h-11"
                >
                  {COPY.today}
                </button>
              </div>
            </>
          ) : (
            <>
              <div
                role="group"
                aria-label={COPY.presets}
                className="mb-2 flex flex-wrap gap-1"
              >
                {RANGE_PRESETS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={count === chosenPreset}
                    onClick={() => choose(presetRange(anchor, count))}
                    className="border-input hover:bg-muted aria-pressed:border-foreground/60 aria-pressed:bg-muted aria-pressed:text-foreground min-h-8 rounded-md border px-2 text-xs aria-pressed:font-medium"
                  >
                    {COPY.lastDays(count)}
                  </button>
                ))}
              </div>
              <DayPicker
                mode="range"
                resetOnSelect
                autoFocus
                animate={!reducedMotion}
                weekStartsOn={1}
                fixedWeeks
                showOutsideDays
                navLayout="after"
                defaultMonth={localDate(draft.to ?? draft.from ?? anchor)}
                selected={
                  draft.from === undefined
                    ? undefined
                    : {
                        from: localDate(draft.from),
                        to: draft.to === undefined ? undefined : localDate(draft.to),
                      }
                }
                today={today ? localDate(today) : undefined}
                onSelect={(range) =>
                  setDraft({
                    from: range?.from ? isoLocalDate(range.from) : undefined,
                    to: range?.to ? isoLocalDate(range.to) : undefined,
                  })
                }
                formatters={{ formatWeekdayName: formatWeekday }}
                components={{ Chevron: chevron }}
                classNames={DAY_CLASS_NAMES}
              />
              <div className="border-border mt-2 border-t pt-2">
                <p
                  id={statusId}
                  role={drafted === "too-long" ? "alert" : "status"}
                  className={cn(
                    "text-xs",
                    drafted === "too-long" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {draftStatus}
                </p>
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={close}
                    className="border-input hover:bg-muted min-h-8 rounded-md border px-3 text-xs font-medium pointer-coarse:min-h-11"
                  >
                    {COPY.cancel}
                  </button>
                  <button
                    type="button"
                    aria-describedby={statusId}
                    disabled={drafted === null || drafted === "too-long"}
                    onClick={() => {
                      if (drafted !== null && drafted !== "too-long") choose(drafted);
                    }}
                    className="bg-foreground text-background hover:bg-foreground/90 min-h-8 rounded-md px-3 text-xs font-medium disabled:opacity-50"
                  >
                    {COPY.apply}
                  </button>
                </div>
              </div>
            </>
          )}
        </PopoverContent>
      </div>
    </Popover>
  );
}
