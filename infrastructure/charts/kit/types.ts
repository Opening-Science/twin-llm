/**
 * The chart kit's data and prop types, in one place so the wearables and Lab
 * screens import them from `infrastructure/charts/kit` alongside the
 * components.
 *
 * Every chart takes plain data, a `category` (its colour comes from
 * CATEGORY_TOKEN) and a `state`. Display strings such as hero numbers arrive
 * formatted: the screen knows the unit and the locale, the kit only draws.
 * Sentences arrive as props too; the kit writes no copy of its own beyond
 * axis words (MIN, MAX, weekday letters).
 */

import type { ReactNode } from "react";

import type { Category, SeriesToken } from "../category-token";
import type {
  AxisScale,
  DaySample,
  Estimate,
  NullSummary,
  RadarAxis,
  Range,
  RingPart,
  SleepStage,
  StageSpan,
  StreakDay,
} from "./kit-geometry";

export type { Category } from "../category-token";
export type {
  DaySample,
  Estimate,
  RadarAxis,
  Range,
  RingPart,
  SleepStage,
  StageSpan,
  StreakDay,
} from "./kit-geometry";

/** default draws the data; loading draws its shape; empty draws the outline of the chart to come. */
export type ChartState = "default" | "loading" | "empty";

type Base = Readonly<{
  category: Category;
  state?: ChartState;
}>;

/**
 * Every chart is one named group, so a screen reader says what it is even
 * outside a card. Each chart has a default name; pass the card's label to
 * use that instead.
 */
export type Named = Readonly<{
  /** The chart's accessible name; use the card's label. */
  label?: string;
}>;

/**
 * A chart given readouts becomes interactive: one tab stop, scrubbed by
 * hover, a finger or the arrow keys, with a readout line above it saying
 * the focused point. Without readouts it stays a picture under the
 * sentence. Put such a chart in an `InsightCard` with `interactive`.
 */
export type Interactive = Named &
  Readonly<{
    /** A point focused from the start, for example in the gallery. */
    defaultFocus?: number;
  }>;

/**
 * The heading level of a card's label, so cards nest under the page's own
 * section headings: h3 under an h2 section (the default), h4 under an h3.
 */
export type HeadingLevel = 2 | 3 | 4;

/** The ranges a card can switch between; the card only reports the choice. */
export type ChartRange = "day" | "week" | "month";

/** C03: label row, one sentence, a hairline, one body. */
export type InsightCardProps = Base &
  Readonly<{
    /** A study series colour in place of the category's: a study is not a wearable category. */
    series?: SeriesToken;
    /** A noun, optionally scoped: "Sleep: Stages". */
    label: string;
    /** The label's heading level; 3 unless the card sits deeper in the page's outline. */
    headingLevel?: HeadingLevel;
    headerAction?: ReactNode;
    headerMeta?: ReactNode;
    bodyClassName?: string;
    /** The one insight sentence; also what a screen reader reads for the chart. */
    sentence: string;
    /** Shown under the chart when state is empty, e.g. "7 nights needed". */
    emptyNote?: string;
    /**
     * The body holds an interactive chart: it is not hidden, since the
     * chart's group and readout are its accessible layer.
     */
    interactive?: boolean;
    /** A Day / Week / Month switch in the card's header; the caller swaps the data. */
    ranges?: Readonly<{
      value: ChartRange;
      onChange: (range: ChartRange) => void;
      options?: readonly ChartRange[];
    }>;
    children?: ReactNode;
  }>;

/** A labelled hero value: "Today" and "8,492 steps". */
export type HeroValue = Readonly<{ label: string; value: string; unit?: string }>;

/** C04: today in the category colour, the reference in grey. */
export type ComparisonPairProps = Base &
  Named &
  Readonly<{
    today: HeroValue;
    /** Left out when there is nothing known to compare with: today stands alone. */
    reference?: HeroValue;
    emphasizePrimary?: boolean;
  }>;

/** C05: today's running total against the usual one, `now` from 0 to 1. */
export type CumulativeDayProps = Base &
  Interactive &
  Readonly<{
    compact?: boolean;
    today: readonly DaySample[];
    average: readonly DaySample[];
    now: number;
    /** Three axis words; defaults to the day in the display locale, "00:00", "12:00", "24:00". */
    axis?: readonly [string, string, string];
  }>;

/** C06: seven bars and an average line spanning the card. */
export type WeeklyBarsProps = Base &
  Interactive &
  Readonly<{
    values: readonly (number | null)[];
    /** One readout per value, e.g. "Tue · 9,140 steps"; makes the chart interactive. */
    readouts?: readonly (string | null)[];
    average: number | null;
    caption: string;
    hero: string;
    unit?: string;
    weekStart?: 0 | 1;
    /** One letter per bar, for seven days that are not a calendar week, e.g. F S S M T W T. */
    letters?: readonly string[];
    /** Makes the bars a picker: a click, a tap, Enter or Space on a bar chooses it. */
    onPick?: (index: number) => void;
  }>;

/** C07: done days filled, other days on the track, today outlined. */
export type StreakGridProps = Base &
  Interactive &
  Readonly<{
    days: readonly StreakDay[];
    today: string;
    weekStart?: 0 | 1;
    /** The outlined day, when it is not today: a calendar that picks a day. */
    selected?: string;
    /** Makes the grid a picker: a click, a tap, Enter or Space on a day chooses it. */
    onSelect?: (date: string) => void;
  }>;

/** C08: one bar from minimum to maximum per bucket, MIN and MAX written. */
export type RangeBarsProps = Base &
  Interactive &
  Readonly<{
    buckets: readonly (Range | null)[];
    /** Start and end words for the axis, e.g. ["06:00", "Now"]. */
    axis?: readonly [string, string];
    /** How a MIN/MAX number is written; defaults to whole numbers. */
    format?: (value: number) => string;
    /** The unit after MIN and MAX numbers, e.g. "bpm": "MAX 114 bpm". */
    unit?: string;
    showExtrema?: boolean;
    /** Chart height in pixels, at least 112 (default 168). */
    height?: number;
  }>;

/** C09: four lanes with a duration under each label. */
export type HypnogramProps = Base &
  Interactive &
  Readonly<{
    compact?: boolean;
    /** Fill the plot space inside a height-constrained flex column. */
    fillHeight?: boolean;
    /** The night's stages in order. */
    spans?: readonly StageSpan[];
    /**
     * Minutes per stage, for a source that gives totals but not the order
     * (WHOOP). Each lane then shows one bar, the longest stage full width.
     */
    totals?: Readonly<Partial<Record<SleepStage, number>>>;
    /** The vendor's word for the core lane: Apple's "Core" or Oura's "Light". Defaults to "Core". */
    coreWord?: "Core" | "Light";
    /** Lane words; defaults to Awake, REM, Core (or `coreWord`), Deep. Overrides `coreWord`. */
    labels?: Readonly<Partial<Record<SleepStage, string>>>;
    /** Start and end words for the axis, e.g. ["23:04", "06:31"]. */
    axis?: readonly [string, string];
    /** How a duration in the spans' unit is written; defaults to "1 hr 5 min" from minutes. */
    duration?: (amount: number) => string;
    /**
     * A replay time in the spans' unit. Before the night ends, only the
     * stages up to it are drawn (on the whole night's axis), the lane totals
     * count to it, and a line marks it. Unset or past the end: the whole night.
     */
    now?: number;
  }>;

/** C10: a segmented ring with the score inside and a breakdown beside it. */
export type ScoreRingProps = Base &
  Interactive &
  Readonly<{
    compact?: boolean;
    title: string;
    /** A describing word for the band, e.g. "High". */
    band: string;
    parts: readonly (RingPart & { label: string })[];
  }>;

/** C12: this month in the category colour, last month on the track. */
export type MonthComparisonProps = Base &
  Named &
  Readonly<{
    current: Readonly<{ month: string; value: number | null; display: string }>;
    previous: Readonly<{ month: string; value: number | null; display: string }>;
  }>;

/** C13: daily bars in grey, the last one highlighted, and the usual value as a line. */
export type ConsistencyProps = Base &
  Interactive &
  Readonly<{
    values: readonly (number | null)[];
    /** One readout per night, e.g. "3 Nov · 23:48"; makes the chart interactive. */
    readouts?: readonly (string | null)[];
    target: number | null;
    reference: HeroValue;
    last: HeroValue;
    /** The bar in the category colour; the last one with a value when left out. */
    highlight?: number;
    axis?: readonly [string, string];
    /**
     * Where the bars start instead of zero, e.g. 22:00 as 1,320 minutes, so a
     * 30-minute shift near 23:00 is visible.
     */
    floor?: number;
    /** The usual range, drawn as a grey band behind the bars and named "Usual". */
    usual?: Readonly<{ low: number; high: number; label?: string }>;
    /**
     * Coloured parts stacked bottom first within each bar, adding up to its
     * value (e.g. minutes at each activity level). The highlighted bar stays
     * full strength; the others step back. Readouts should name the parts.
     */
    stacks?: readonly Readonly<{ color: string; values: readonly (number | null)[] }>[];
    /**
     * Makes the bars a picker: a click, a tap, Enter or Space on a bar chooses
     * it (the index of `values`). Hover still previews; choosing is not a toggle.
     */
    onPick?: (index: number) => void;
  }>;

/** R1: a research figure. */
export type ResearchFigureProps = Base &
  Interactive &
  Readonly<{
    /** A study series colour in place of the category's; rows with their own `series` keep theirs. */
    series?: SeriesToken;
    /** What the axis measures, written under its ticks inside the figure, e.g. "Rate ratio". */
    axisTitle?: string;
  }> &
  (
    | Readonly<{
        kind: "estimates";
        /** Rows may carry `series` (shared colour, named in a legend) and `expected` (a grey tick). */
        estimates: readonly Estimate[];
        /** A null, control or expected value, drawn as a grey rule. */
        reference?: Readonly<{ value: number; label: string }>;
        domain?: readonly [number, number];
        /** "log" for ratios: ticks at 0.5, 1, 2, 4, 8. */
        scale?: AxisScale;
        /**
         * Series keys to colour first, in this order; the rest follow in
         * natural order. Without it a series keeps one colour on every screen.
         */
        seriesOrder?: readonly string[];
      }>
    | Readonly<{
        kind: "pairs";
        /** One group per dataset; each group has two estimates, e.g. sensitivity and specificity. */
        groups: readonly Readonly<{
          label: string;
          estimates: readonly [Estimate, Estimate];
        }>[];
      }>
    | Readonly<{
        kind: "null";
        /** The null's draws, drawn as a histogram… */
        draws?: readonly number[];
        /** …or its summary, drawn as a band with its mean. */
        summary?: NullSummary;
        /** Words under the null's mean when given as a summary, e.g. "Shuffled, 200 runs". */
        nullLabel?: string;
        observed: number;
        observedLabel: string;
        format?: (value: number) => string;
      }>
  );

/** R2: one Lab result: what was checked, the outcome word and its numbers. */
export type LabResultCardProps = Base &
  Readonly<{
    title: string;
    /** The title's heading level; 3 unless the card sits deeper in the page's outline. */
    headingLevel?: HeadingLevel;
    /** The outcome is always a word; colour only follows it. */
    outcome: Readonly<{ word: string; tone: "pass" | "fail" | "neutral" }>;
    sentence: string;
    rows: readonly Readonly<{ label: string; value: string }>[];
  }>;

/** C19: a tiny line beside a compact row's number; a picture only. */
export type SparklineProps = Readonly<{
  /** Left out, the line takes the colour of the text around it, such as a tile's own. */
  category?: Category;
  state?: ChartState;
  values: readonly (number | null)[];
}>;

/** One day of a C20 trend, written for a reader: "Sat 7 Nov" and "54 bpm", or null without a reading. */
export type TrendDay = Readonly<{
  day: string;
  value: number | null;
  readout: string | null;
}>;

/** C20: today and usual as numbers, over a small line of the days before with the usual range behind it. */
export type TrendTileProps = Base &
  Readonly<{
    /** The chart's accessible name; use the card's label. */
    label: string;
    today: HeroValue;
    reference: HeroValue;
    /** Oldest first; the last one is the marked point. */
    days: readonly TrendDay[];
    /** The usual range and its words, "Usual range 52 to 56 bpm"; null while there is none. */
    band: Readonly<{ low: number; high: number; label: string }> | null;
    /** The days drawn, in words: "Last 14 days". */
    span: string;
    /** The first and the last date. */
    axis: readonly [string, string];
    /** Said on a day without a reading. */
    missing: string;
    /** The value column's heading in the table a screen reader gets. */
    measure: string;
    defaultFocus?: number;
  }>;

/** C18: three to about eight axes, each on its own 0 to max; today against the reference. */
export type RadarProps = Base &
  Interactive &
  Readonly<{
    axes: readonly RadarAxis[];
    /**
     * What the two shapes are, written as a key above the chart: the coloured
     * one ("Last 7 days") and the grey outline ("Usual"). The grey entry is
     * left out while no axis has a reference.
     */
    names?: Readonly<{ value: string; reference: string }>;
    /** A plain line under the chart, such as which parts have no reference yet. */
    note?: string;
  }>;

/**
 * A vendor's own logo file, shown unmodified: never recoloured, cropped or
 * redrawn. `width` and `height` are the file's own proportions; the row
 * draws it `size` pixels high (30 by default) centred on its tile. `darkSrc` is the vendor's version for dark
 * backgrounds, when the guidelines give one. `attribution` is the word
 * the vendor asks for with its data, such as "Data by"; the row leads its
 * detail line with it and the vendor's name.
 */
export type VendorLogo = Readonly<{
  src: string;
  darkSrc?: string;
  alt: string;
  width: number;
  height: number;
  size?: number;
  attribution?: string;
}>;

/** One device or source in a C15 list. */
export type DeviceRow = Readonly<{
  name: string;
  /** A short line under the name, e.g. "Synced 4 minutes ago". */
  detail?: string;
  /** A word on the right; colour follows the word, never replaces it. */
  status?: Readonly<{ word: string; tone: "ok" | "warn" | "neutral" }>;
  logo?: VendorLogo;
  /**
   * Leave out the logo's attribution word on this row, e.g. no "Data by" on
   * a WHOOP row that is not linked. The logo itself stays.
   */
  hideAttribution?: boolean;
  /**
   * Makes the row a link with a chevron. With `actions` only the name is the
   * link, since a link cannot hold buttons.
   */
  href?: string;
  /** Buttons at the end of the row, such as Refresh, View or Unlink. */
  actions?: ReactNode;
}>;

/** C15: a group of rows, one per device or source. */
export type DeviceListProps = Base &
  Named &
  Readonly<{
    /** The group's heading; leave it out when the list sits under a heading of its own. */
    title?: string;
    /**
     * Without a frame the rows sit straight on their parent, such as a card
     * that already frames them; hairlines between rows stay.
     */
    framed?: boolean;
    rows: readonly DeviceRow[];
    /** Shown in place of the rows when state is empty, e.g. "No device linked yet". */
    emptyNote?: string;
  }>;
