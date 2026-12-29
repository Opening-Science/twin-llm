/**
 * The chart kit: one component per board number, plus two research pieces
 * of our own, their prop and data types, the category colours and the pure
 * geometry. Screens import from here.
 */

export * from "./types";
export {
  CATEGORY_TOKEN,
  REFERENCE_TEXT_CLASS,
  categoryTextClass,
  conditionToken,
  tokenTextClass,
  type SeriesToken,
} from "../category-token";
export * from "./kit-geometry";
export { CARD_TWO_COLUMNS } from "./card-steps";
export { NoValue } from "./no-value";
export {
  ChartFocusFrame,
  ChartGroup,
  ChartReadout,
  dimmed,
  mutedUnlessFocused,
  useChartFocus,
  type ChartFocus,
  type Pick,
} from "./chart-focus";

export { InsightCard } from "./c03-insight-card";
export { CardDot, CardPulse } from "./card-pulse";
export { ComparisonPair } from "./c04-comparison-pair";
export { CumulativeDay } from "./c05-cumulative-day";
export { WeeklyBars } from "./c06-weekly-bars";
export { StreakGrid } from "./c07-streak-grid";
export { RangeBars, withUnit } from "./c08-range-bars";
export { dayAxis, formatClock, formatDuration } from "./format";
export { Hypnogram, hoursMinutes } from "./c09-hypnogram";
export {
  IntervalTimeline,
  type IntervalLane,
  type IntervalSpan,
} from "./interval-timeline";
export { ScoreRing } from "./c10-score-ring";
export { DeviceList, detailLine } from "./c15-device-list";
export { VENDOR_LOGOS } from "./vendor-logos";
export { MonthComparison } from "./c12-month-comparison";
export { Consistency } from "./c13-consistency";
export { Radar, radarHeight } from "./c18-radar";
export { Sparkline, sparkRuns } from "./c19-sparkline";
export { TrendTile, trendLine } from "./c20-trend-tile";
export { ResearchFigure } from "./r1-research-figure";
export { LabResultCard } from "./r2-lab-result-card";
