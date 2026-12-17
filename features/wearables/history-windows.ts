import { utcDay } from "@/infrastructure/day-key";

import {
  MAX_INCLUSIVE_DAYS,
  parseUtcDate,
  shiftDays,
  type SyncDateWindow,
} from "./sync-window";

/**
 * A wearable's whole history as sync windows (#1053). A sync takes one
 * window of at most 90 inclusive days, so [earliest, today] is cut into
 * consecutive windows, newest first: the first ends today, each next one
 * ends the day before the last one started, and the oldest is cut short at
 * `earliest`. Every window is one that `resolveSyncDateWindow` accepts as
 * sent, so no window falls back to the default fortnight.
 *
 * Days are counted, not months, so a leap day is simply one more day.
 */

const MS_PER_DAY = 86_400_000;

/** How far back a full-history sync goes at most. */
export const HISTORY_FLOOR_YEARS = 5;

/**
 * The oldest day a full-history sync asks for: the same date five years
 * back. A 29 February with no twin rolls on to 1 March.
 */
export const historyFloor = (today: string): string | null => {
  const ms = parseUtcDate(today);
  if (ms === null) return null;
  const date = new Date(ms);
  return utcDay(
    new Date(
      Date.UTC(
        date.getUTCFullYear() - HISTORY_FLOOR_YEARS,
        date.getUTCMonth(),
        date.getUTCDate(),
      ),
    ),
  );
};

/** [earliest, today] as ≤90-day windows, newest first; none for a bad or reversed range. */
export const historyWindows = (
  earliest: string,
  today: string,
): readonly SyncDateWindow[] => {
  const startMs = parseUtcDate(earliest);
  const endMs = parseUtcDate(today);
  if (startMs === null || endMs === null || startMs > endMs) return [];
  const inclusiveDays = Math.round((endMs - startMs) / MS_PER_DAY) + 1;
  const count = Math.ceil(inclusiveDays / MAX_INCLUSIVE_DAYS);
  return Array.from({ length: count }, (_, index) => {
    const endDate = shiftDays(today, -index * MAX_INCLUSIVE_DAYS);
    const fullStart = shiftDays(endDate, -(MAX_INCLUSIVE_DAYS - 1));
    return { startDate: fullStart < earliest ? earliest : fullStart, endDate };
  });
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const monthYear = (day: string): Readonly<{ month: string; year: string }> => ({
  month: MONTHS[Number(day.slice(5, 7)) - 1] ?? day.slice(5, 7),
  year: day.slice(0, 4),
});

/** A day's month and year: "Oct 2026". */
export const monthLabel = (day: string): string => {
  const { month, year } = monthYear(day);
  return `${month} ${year}`;
};

/** A window in months for the progress list: "Oct–Dec 2026", "Nov 2025–Jan 2026", "Oct 2026". */
export const windowMonths = (window: SyncDateWindow): string => {
  const from = monthYear(window.startDate);
  const to = monthYear(window.endDate);
  if (from.year !== to.year) return `${from.month} ${from.year}–${to.month} ${to.year}`;
  if (from.month === to.month) return `${to.month} ${to.year}`;
  return `${from.month}–${to.month} ${to.year}`;
};
