import {
  dayAfter,
  dayBefore,
  isCalendarDay,
} from "@/packages/query-tools/replay/local-time";

/**
 * Which nights Your 10-Days shows (#866): a week, the default ten, a month,
 * or a custom stretch of up to 31 nights. Only calendar dates travel in the
 * URL, and anything that does not parse, falls outside the nights on record
 * or runs longer than the cap falls back to the default ten.
 */

export const DEFAULT_NIGHTS = 10;
export const MAX_NIGHTS = 31;

export const RANGE_CHOICES = ["7", "10", "30", "custom"] as const;
export type RangeChoice = (typeof RANGE_CHOICES)[number];

export type NightRange = Readonly<{
  choice: RangeChoice;
  /** The nights shown, oldest first. */
  days: readonly string[];
}>;

/** The first and last night on record. */
export type NightSpan = Readonly<{ first: string; last: string }>;

type Param = string | readonly string[] | undefined;
export type RangeQuery = Readonly<{ range?: Param; from?: Param; to?: Param }>;

const one = (param: Param): string | undefined =>
  typeof param === "string" ? param : undefined;

/** `count` nights ending on `end`, oldest first; calendar days, so a clock change is one night. */
export const rangeDays = (end: string, count: number): readonly string[] =>
  Array.from({ length: Math.max(0, count) }).reduce<readonly string[]>(
    (days) => [dayBefore(days[0] ?? dayAfter(end)), ...days],
    [],
  );

/** Every night from `from` to `to`, both included, or null past the cap. */
const daysBetween = (from: string, to: string): readonly string[] | null => {
  const walk = (day: string, days: readonly string[]): readonly string[] | null =>
    day > to
      ? days
      : days.length === MAX_NIGHTS
        ? null
        : walk(dayAfter(day), [...days, day]);
  return walk(from, []);
};

const inSpan = (day: string, span: NightSpan): boolean =>
  isCalendarDay(day) && day >= span.first && day <= span.last;

const fallback = (span: NightSpan): NightRange => ({
  choice: "10",
  days: rangeDays(span.last, DEFAULT_NIGHTS),
});

/**
 * The range a URL asks for. Week, 10 days and Month end on the last night on
 * record. Custom needs both dates inside the record (reversed dates are
 * swapped); "custom" alone opens the form on the default ten.
 */
export const parseRange = (query: RangeQuery, span: NightSpan): NightRange => {
  const range = one(query.range);
  const from = one(query.from);
  const to = one(query.to);
  if (range === undefined || range === "10") return fallback(span);
  if (range === "7" || range === "30") {
    return { choice: range, days: rangeDays(span.last, Number(range)) };
  }
  if (range !== "custom") return fallback(span);
  if (from === undefined && to === undefined) {
    return { ...fallback(span), choice: "custom" };
  }
  if (
    from === undefined ||
    to === undefined ||
    !inSpan(from, span) ||
    !inSpan(to, span)
  ) {
    return fallback(span);
  }
  const [start, end] = from <= to ? [from, to] : [to, from];
  const days = daysBetween(start, end);
  return days === null ? fallback(span) : { choice: "custom", days };
};

/** The URL of a range choice; the default ten needs no parameter. */
export const rangeHref = (path: string, choice: RangeChoice): string =>
  choice === "10" ? path : `${path}?${new URLSearchParams({ range: choice }).toString()}`;

const WORDS = [
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

/** "Seven nights", "Ten nights", "30 nights": words up to ten, then figures. */
export const nightsTitle = (count: number): string =>
  `${WORDS[count - 1] ?? String(count)} ${count === 1 ? "night" : "nights"}`;
