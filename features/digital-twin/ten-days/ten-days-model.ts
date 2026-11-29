import {
  EMPTY_VALUE,
  formatDate,
  formatMeasure,
  formatNumber,
} from "@/infrastructure/format-measure";
import { type StatusTone } from "@/infrastructure/ui-kit/status-badge";
import { type NightSummary } from "@/packages/query-tools/replay/nights";
import { type Status } from "@/packages/query-tools/replay/status-rules";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";

/**
 * What the ten-night view shows, worked out from the night summaries
 * (`packages/query-tools/replay/nights.ts`). Pure, so the words and numbers
 * are tested without a browser. A value the summary does not have stays
 * missing: it shows as `—` with the summary's own reason, never as 0.
 */

const COPY = YOUR_TEN_DAYS_COPY;

export type Provenance = "measured" | "derived";

/** One line of the selected night's card: a value, where it comes from, and how. */
export type DetailLine = Readonly<{
  label: string;
  value: string;
  /** Null when the value is missing. */
  provenance: Provenance | null;
  /** The device for a measured value, the reason when missing; null for a derived one. */
  note: string | null;
  /** How a derived value is worked out, shown behind "How is this worked out?". */
  rule: string | null;
}>;

export type Band = Readonly<{ low: number; high: number }>;

export type TenDayColumn = Readonly<{
  day: string;
  weekday: string;
  /** Day of the month, for the short label in the day row: `26`. */
  dayOfMonth: string;
  date: string;
  resting: number | null;
  hrv: number | null;
  restingBand: Band | null;
  hrvBand: Band | null;
  status: Status;
  /** The status in words, for the compact strip's label. */
  statusWords: string;
}>;

export type NightDetail = Readonly<{
  day: string;
  title: string;
  availability: string;
  status: Readonly<{
    words: string;
    tone: StatusTone;
    reason: string;
    /** For a notable night: what the word means, so it never reads as a verdict. */
    note: string | null;
  }>;
  sentence: string;
  lines: readonly DetailLine[];
  sources: string;
}>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** The weekday of a calendar day, read in UTC so it never shifts with the viewer's zone. */
const weekdayOf = (day: string): string =>
  WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!;

const TONES: Readonly<Record<Status, StatusTone>> = {
  usual: "neutral",
  notable: "neutral",
  worth_a_look: "neutral",
  insufficient_data: "off",
  not_classified: "off",
};

type Valued = Readonly<{ state: "available"; value: number }>;
type Missing = Readonly<{ state: "unavailable"; text: string }>;

const valueOf = (item: Valued | Missing): number | null =>
  item.state === "available" ? item.value : null;

const bandOf = (
  band: Readonly<{ state: "available"; low: number; high: number }> | Missing,
): Band | null =>
  band.state === "available" ? { low: band.low, high: band.high } : null;

/** A signed whole difference in bpm: `+8 bpm`, `−2 bpm`, `0 bpm`. */
export const signedBpm = (value: number): string => {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(rounded), 0)} bpm`;
};

const missing = (label: string, text: string): DetailLine => ({
  label,
  value: EMPTY_VALUE,
  provenance: null,
  note: text,
  rule: null,
});

/**
 * The summary writes heart rate as `/min`, the unit it is stored in; a person
 * reads bpm everywhere else on the page, so the shown text says bpm too.
 */
export const inBpm = (text: string): string => text.replaceAll(" /min", " bpm");

export const tenDayColumns = (nights: readonly NightSummary[]): readonly TenDayColumn[] =>
  nights.map((night) => ({
    day: night.day,
    weekday: weekdayOf(night.day),
    dayOfMonth: formatNumber(Number(night.day.slice(8, 10)), 0),
    date: formatDate(night.day, "short"),
    resting: valueOf(night.resting_heart_rate),
    hrv: valueOf(night.hrv),
    restingBand: bandOf(night.bands.resting_heart_rate),
    hrvBand: bandOf(night.bands.hrv),
    status: night.status.status,
    statusWords: night.status.words,
  }));

/** Above this many nights the day row becomes a compact strip of small squares. */
export const COMPACT_ABOVE_NIGHTS = 10;

/** Whether a night gets the strip's dot: the nights to look at. */
export const isFlagged = (status: Status): boolean =>
  status === "notable" || status === "worth_a_look";

/** A compact square says everything aloud: its date, the resting heart rate and the status. */
export const compactDayLabel = (column: TenDayColumn): string =>
  `${formatDate(column.day, "weekday")}: ${
    column.resting === null ? EMPTY_VALUE : `${formatNumber(column.resting, 0)} bpm`
  }, ${column.statusWords}`;

export const nightDetail = (night: NightSummary): NightDetail => {
  const resting = night.resting_heart_rate;
  const hrv = night.hrv;
  const delta = night.resting_delta;
  const low = night.lowest_night_heart_rate;
  const peak = night.peak_heart_rate;
  const steps = night.steps;
  const activity = night.activity_minutes;
  const lines: readonly DetailLine[] = [
    resting.state === "available"
      ? {
          label: COPY.resting,
          value: formatMeasure("heartRate", resting.value),
          provenance: "measured",
          note: resting.source,
          rule: null,
        }
      : missing(COPY.resting, resting.text),
    delta.state === "available"
      ? {
          label: COPY.delta,
          value: signedBpm(delta.value),
          provenance: "derived",
          note: null,
          rule: delta.rule,
        }
      : missing(COPY.delta, delta.text),
    hrv.state === "available"
      ? {
          label: COPY.hrv,
          value: formatMeasure("hrv", hrv.value),
          provenance: "measured",
          note: hrv.source,
          rule: null,
        }
      : missing(COPY.hrv, hrv.text),
    low.state === "available"
      ? {
          label: COPY.lowestNight,
          value: formatMeasure("heartRate", low.value),
          provenance: "derived",
          note: null,
          rule: low.rule,
        }
      : missing(COPY.lowestNight, low.text),
    peak.state === "available"
      ? {
          label: COPY.peak,
          value: formatMeasure("heartRate", peak.value),
          provenance: "derived",
          note: null,
          rule: peak.rule,
        }
      : missing(COPY.peak, peak.text),
    steps.state === "available"
      ? {
          label: COPY.steps,
          value: steps.complete
            ? formatMeasure("steps", steps.value)
            : `${formatMeasure("steps", steps.value)}, ${COPY.stepsPartial}`,
          provenance: "derived",
          note: null,
          rule: steps.rule,
        }
      : missing(COPY.steps, steps.text),
    activity.state === "available"
      ? {
          label: COPY.activity,
          value: COPY.activityValue(
            formatMeasure("sleepMinutes", activity.walk),
            formatMeasure("sleepMinutes", activity.run),
          ),
          provenance: "derived",
          note: null,
          rule: COPY.activityRule,
        }
      : missing(COPY.activity, activity.text),
  ];
  return {
    day: night.day,
    title: formatDate(night.day, "weekday"),
    availability: night.availability_text,
    status: {
      words: night.status.words,
      tone: TONES[night.status.status],
      reason: inBpm(night.status.reason),
      note:
        night.status.status === "notable" || night.status.status === "worth_a_look"
          ? COPY.lookNote
          : null,
    },
    sentence: inBpm(night.sentence),
    lines,
    sources: night.sources.length > 0 ? night.sources.join(", ") : COPY.noSources,
  };
};

/** The index a key moves the selection to in a row of `count` days, or null for other keys. */
export const stepIndex = (key: string, index: number, count: number): number | null => {
  if (key === "ArrowRight" || key === "ArrowDown") return Math.min(count - 1, index + 1);
  if (key === "ArrowLeft" || key === "ArrowUp") return Math.max(0, index - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
};

/** Up to this many nights, every point and every date is labelled. */
export const LABEL_ALL_NIGHTS = 14;

/**
 * The points that show their number: all of them for a short range; over a
 * long one only the selected night and the lowest and highest, so the labels
 * never run into each other.
 */
export const labelledPoints = (
  values: readonly (number | null)[],
  selected: number,
): ReadonlySet<number> => {
  if (values.length <= LABEL_ALL_NIGHTS) {
    return new Set(values.flatMap((value, index) => (value === null ? [] : [index])));
  }
  const present = values.flatMap((value, index) =>
    value === null ? [] : [{ value, index }],
  );
  const lowest = present.reduce<(typeof present)[number] | null>(
    (best, one) => (best === null || one.value < best.value ? one : best),
    null,
  );
  const highest = present.reduce<(typeof present)[number] | null>(
    (best, one) => (best === null || one.value > best.value ? one : best),
    null,
  );
  return new Set([
    ...(values[selected] === null || values[selected] === undefined ? [] : [selected]),
    ...(lowest === null ? [] : [lowest.index]),
    ...(highest === null ? [] : [highest.index]),
  ]);
};

/** Whether a night's date shows under the chart: every night for a short range, else every seventh back from the last, and the selected one. */
export const labelledDate = (count: number, index: number, selected: number): boolean =>
  count <= LABEL_ALL_NIGHTS || index === selected || (count - 1 - index) % 7 === 0;
