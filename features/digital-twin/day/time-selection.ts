import { dayAfter, isCalendarDay } from "@/packages/query-tools/replay/local-time";

/**
 * What Your Day shows: one day, or an inclusive stretch of up to a year that
 * the replay plays from start to end. Only calendar dates travel in the URL
 * (`date`, or `start` and `end`, or a `range` preset ending on the last day
 * on record); the person and the time zone never do. Anything malformed,
 * repeated or longer than the cap falls back to one day, with the reason, so
 * the page can say what to fix without losing the 3D view.
 */

export const YOUR_DAY_HREF = "/digital-twin/your-day";
export const MAX_RANGE_DAYS = 365;
/** The quick ranges, in days: a week, a month, 3 and 6 months, a year (#1053). */
export const RANGE_PRESETS = [7, 30, 90, 180, 365] as const;
/** Ranges a link may ask for: the quick ranges, and ten days for old Your 10-Days links. */
const LINKED_RANGES: readonly number[] = [...RANGE_PRESETS, 10];

export type DaySelection = Readonly<{ mode: "day"; day: string }>;
export type RangeSelection = Readonly<{ mode: "range"; start: string; end: string }>;
export type TimeSelection = DaySelection | RangeSelection;
export type SelectionProblem = "invalid" | "too-long";

type Param = string | readonly string[] | undefined;
export type SelectionQuery = Readonly<{
  date?: Param;
  start?: Param;
  end?: Param;
  range?: Param;
}>;

const MS_PER_DAY = 86_400_000;

const utc = (day: string): number => {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1);
};

/** Calendar days from `start` to `end`, both included; a clock change is still one day. */
export const dayCount = (start: string, end: string): number =>
  Math.round((utc(end) - utc(start)) / MS_PER_DAY) + 1;

/** `day` moved by `days` calendar days. */
export const shiftDay = (day: string, days: number): string =>
  new Date(utc(day) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** Every day of a selection, oldest first: one for a day, up to the cap for a range. */
export const selectionDays = (selection: TimeSelection): readonly string[] => {
  if (selection.mode === "day") return [selection.day];
  const days: string[] = [];
  for (
    let day = selection.start;
    day <= selection.end && days.length < MAX_RANGE_DAYS;
    day = dayAfter(day)
  ) {
    days.push(day);
  }
  return days;
};

/** The range of `count` days ending on `end`. */
export const presetRange = (end: string, count: number): RangeSelection => ({
  mode: "range",
  start: shiftDay(end, -(Math.min(Math.max(count, 1), MAX_RANGE_DAYS) - 1)),
  end,
});

/** The quick range a selection is, so its chip shows as chosen; else null. */
export const matchingPreset = (selection: TimeSelection | null): number | null =>
  selection === null || selection.mode !== "range"
    ? null
    : (RANGE_PRESETS.find(
        (count) => presetRange(selection.end, count).start === selection.start,
      ) ?? null);

/** Where a new preset ends: the day shown, or the last day of the range shown. */
export const lastDayOf = (selection: TimeSelection): string =>
  selection.mode === "day" ? selection.day : selection.end;

/**
 * A range from two picked days, either way round. One day is a day, not a
 * range; past the cap, the reason instead.
 */
export const rangeOf = (from: string, to: string): TimeSelection | "too-long" => {
  const [start, end] = from <= to ? [from, to] : [to, from];
  if (start === end) return { mode: "day", day: start };
  if (dayCount(start, end) > MAX_RANGE_DAYS) return "too-long";
  return { mode: "range", start, end };
};

const single = (param: Param): string | undefined | null =>
  param === undefined ? undefined : typeof param === "string" ? param : null;

const isDay = (value: string | undefined | null): value is string =>
  typeof value === "string" && isCalendarDay(value);

/**
 * The selection a URL asks for. `fallback` is the day shown without a date;
 * `anchor` is where a `range` preset ends (the last day on record).
 */
export const parseTimeSelection = (
  query: SelectionQuery,
  fallback: string,
  anchor: string = fallback,
): Readonly<{ selection: TimeSelection; problem: SelectionProblem | null }> => {
  const date = single(query.date);
  const start = single(query.start);
  const end = single(query.end);
  const range = single(query.range);
  const fallbackDay = isDay(date) ? date : fallback;
  const fail = (problem: SelectionProblem) => ({
    selection: { mode: "day", day: fallbackDay } as const,
    problem,
  });
  if ([date, start, end, range].includes(null)) return fail("invalid");
  if (date !== undefined && !isDay(date)) return fail("invalid");
  if (start !== undefined || end !== undefined) {
    if (!isDay(start) || !isDay(end)) return fail("invalid");
    const selection = rangeOf(start, end);
    return selection === "too-long" ? fail("too-long") : { selection, problem: null };
  }
  if (range !== undefined) {
    const count = Number(range);
    if (!LINKED_RANGES.includes(count)) return fail("invalid");
    return { selection: presetRange(anchor, count), problem: null };
  }
  return { selection: { mode: "day", day: fallbackDay }, problem: null };
};

/** The query string of a selection. */
/** The address's query for a selection; `subject` keeps whose body the day plays on. */
export const selectionSearch = (
  selection: TimeSelection,
  subject?: string | null,
): string =>
  new URLSearchParams({
    ...(selection.mode === "day"
      ? { date: selection.day }
      : { start: selection.start, end: selection.end }),
    ...(subject ? { subject } : {}),
  }).toString();

export const selectionHref = (selection: TimeSelection): string =>
  `${YOUR_DAY_HREF}?${selectionSearch(selection)}`;

/**
 * Where an old Your 10-Days link lands (#866, #947): a focused night (`day`,
 * as "Back to Your 10-Days" made them) opens that date; otherwise its presets
 * become the same presets here and a custom stretch becomes a range. Anything
 * else opens the last ten days.
 */
export const legacyTenDaysHref = (
  query: Readonly<{ range?: Param; from?: Param; to?: Param; day?: Param }>,
): string => {
  const range = single(query.range);
  const from = single(query.from);
  const to = single(query.to);
  const day = single(query.day);
  const params: Record<string, string> = isDay(day)
    ? { date: day }
    : range === "custom" && isDay(from) && isDay(to)
      ? { start: from <= to ? from : to, end: from <= to ? to : from }
      : { range: range === "7" || range === "30" ? range : "10" };
  return `${YOUR_DAY_HREF}?${new URLSearchParams(params).toString()}`;
};
