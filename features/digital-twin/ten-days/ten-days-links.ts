/**
 * The links between Your 10-Days and Your Day (#947). Only a calendar date
 * travels in the URL; the person and the time zone stay where they are, so
 * a link can never switch who is shown.
 */

const YOUR_DAY = "/digital-twin/your-day";
const YOUR_TEN_DAYS = "/digital-twin/your-10-days";

/** Marks a Your Day visit that came from the ten-day view, so it can offer the way back. */
export const FROM_TEN_DAYS = "10-days";

/** Your Day on this date, remembering where it was opened from. */
export const openDayHref = (day: string): string =>
  `${YOUR_DAY}?${new URLSearchParams({ date: day, from: FROM_TEN_DAYS }).toString()}`;

/** Back to the ten-day view with this night selected again. */
export const backToTenDaysHref = (day: string): string =>
  `${YOUR_TEN_DAYS}?${new URLSearchParams({ day }).toString()}`;

/**
 * The date asked for, when it is one of the dates on offer; otherwise the
 * fallback. A date outside the range is never swapped for a neighbour's.
 */
export const pickDay = (
  asked: string | readonly string[] | undefined,
  days: readonly string[],
  fallback: string,
): string => (typeof asked === "string" && days.includes(asked) ? asked : fallback);
