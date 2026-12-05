"use client";

import { InsightCard, StreakGrid } from "@/infrastructure/charts/kit";
import { formatDate } from "@/infrastructure/format-measure";

import { CalendarLegend } from "../../shared/kit-day-cards";
import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../../twin-page-copy";

/**
 * The days Your Day can replay, as the deck's calendar (#984), in place of
 * the date arrows: filled where the night was measured, the day shown
 * outlined. Picking a day replays it; the arrows and Up and Down move a
 * day or a week, Enter picks.
 */

const COPY = YOUR_TEN_DAYS_COPY;

const shortDay = (day: string): string =>
  formatDate(day, "weekday").replace(/ \d{4}$/, "");

export const YourDayCalendar = ({
  days,
  selected,
  onSelect,
}: Readonly<{
  days: readonly Readonly<{ date: string; measured: boolean }>[];
  selected: string;
  onSelect: (day: string) => void;
}>) => (
  <InsightCard
    category="heart"
    label={YOUR_DAY_COPY.calendar}
    sentence={YOUR_DAY_COPY.calendarSentence(shortDay(selected))}
    interactive
  >
    <StreakGrid
      category="heart"
      label={YOUR_DAY_COPY.calendar}
      days={days.map((day) => ({
        date: day.date,
        done: day.measured,
        readout: `${shortDay(day.date)} · ${day.measured ? COPY.readoutMeasured : COPY.readoutNoData}`,
      }))}
      today={days.at(-1)?.date ?? selected}
      selected={selected}
      onSelect={onSelect}
    />
    <CalendarLegend />
    <p className="sr-only">{YOUR_DAY_COPY.calendarHint}</p>
  </InsightCard>
);
