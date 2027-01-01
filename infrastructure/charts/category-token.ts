/**
 * Which colour each category draws in. Sleep, heart and activity take their
 * area colour, the same as on Today, Health and in the phone apps (the
 * `area-*` values in app/globals.css); glucose and the other blood values in
 * mg/dL keep chart-2's ochre, never activity's amber; the rest share chart-1.
 * The category's word is always written beside its chart: the colour helps,
 * the label decides.
 * chart-5's grey is never a category; it is the reference series, drawn under
 * today.
 *
 * The kit and the screens that use it import this one table, so the mapping
 * is said once.
 */

export type SeriesToken = "chart-1" | "chart-2" | "chart-3" | "chart-4";

/** The area colours a category can take. */
export type AreaToken = "area-sleep" | "area-heart" | "area-activity";

export type CategoryToken = SeriesToken | AreaToken;

export const CATEGORY_TOKEN = {
  sleep: "area-sleep",
  heart: "area-heart",
  hrv: "area-heart",
  activity: "area-activity",
  steps: "area-activity",
  glucose: "chart-2",
  readiness: "chart-1",
  recovery: "chart-1",
  vitals: "chart-1",
} as const satisfies Record<string, CategoryToken>;

export type Category = keyof typeof CATEGORY_TOKEN;

/** Research conditions and datasets take the series in order, then repeat. */
const SERIES: readonly SeriesToken[] = ["chart-1", "chart-2", "chart-3", "chart-4"];

export const conditionToken = (index: number): SeriesToken =>
  SERIES[((Math.trunc(index) % SERIES.length) + SERIES.length) % SERIES.length]!;

/**
 * The text-colour class for a token, written out so Tailwind finds every
 * class in the source. Marks draw with `fill-current` / `stroke-current`.
 */
const TEXT_CLASS: Record<CategoryToken | "chart-reference", string> = {
  "chart-1": "text-chart-1",
  "chart-2": "text-chart-2",
  "chart-3": "text-chart-3",
  "chart-4": "text-chart-4",
  "area-sleep": "text-area-sleep",
  "area-heart": "text-area-heart",
  "area-activity": "text-area-activity",
  "chart-reference": "text-chart-reference",
};

export const tokenTextClass = (token: CategoryToken | "chart-reference"): string =>
  TEXT_CLASS[token];

export const categoryTextClass = (category: Category): string =>
  TEXT_CLASS[CATEGORY_TOKEN[category]];

/** The reference series, always grey. */
export const REFERENCE_TEXT_CLASS = TEXT_CLASS["chart-reference"];
