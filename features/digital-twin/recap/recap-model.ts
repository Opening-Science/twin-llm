// The kit's index is a client module; its formatters are plain functions.
import { formatDuration } from "@/infrastructure/charts/kit/format";
import { formatDate, formatNumber } from "@/infrastructure/format-measure";
import {
  type NightStages,
  type SleepScore,
} from "@/packages/query-tools/replay/sleep-cards";

import {
  OWN_RECAP,
  RECAP_COPY as COPY,
  type RecapCopy,
  recapCopy,
  type RecapViewer,
  UNNAMED_SUBJECT,
} from "./recap-copy";
import { type RecapDay } from "./recap-demo";
import { type WalkRoute } from "./recap-route";

/**
 * Twin Recap's story (#1018), worked out on the server from daily numbers:
 * which cards the period has data for, and what each one says. Pure, so the
 * same days and period always give the same story. A card with nothing to
 * say for the period is left out, never shown empty.
 */

export const RECAP_PERIODS = ["1d", "7d", "10d", "30d", "3m", "6m"] as const;
export type RecapPeriod = (typeof RECAP_PERIODS)[number];

export const PERIOD_DAYS: Readonly<Record<RecapPeriod, number>> = {
  "1d": 1,
  "7d": 7,
  "10d": 10,
  "30d": 30,
  "3m": 91,
  "6m": 182,
};

export const parsePeriod = (value: string | string[] | undefined): RecapPeriod => {
  const one = Array.isArray(value) ? value[0] : value;
  return RECAP_PERIODS.find((period) => period === one) ?? "7d";
};

/** The words a saved card is drawn from: small line, big line, last line. */
export type ShareText = Readonly<{
  kicker: string;
  big: string;
  line: string;
  /**
   * A smaller line under the sentence: on Where you moved, the latest walk,
   * so a saved picture says whose route it shows.
   */
  detail?: string;
  /** A note on the saved picture, drawn only when the picture is: why the route has gaps. */
  pictureNote?: string;
  /** The small print at the foot; personal data when not given. */
  footer?: string;
}>;

export type Bars = Readonly<{
  values: readonly (number | null)[];
  letters: readonly string[];
  readouts: readonly (string | null)[];
  average: number | null;
}>;

/** `rise`: the value went up. No direction is called better: a change is just a change. */
export type Mover = Readonly<{
  label: string;
  sentence: string;
  /** A saved card's line under the label: "Up 317 steps a day against your previous 30 days." */
  line: string;
  /** Before and now, written: "7 hr 39 min → 7 hr 25 min". */
  fromTo: string;
  rise: boolean;
  /** Glucose and labs stay off a shared picture unless the person turns them on. */
  private: boolean;
}>;

/**
 * A card's receipt (spec §7): how its numbers were counted, so every number
 * traces back to its readings. A gap is a gap (`value: null`), never filled.
 */
export type ReceiptSheet = Readonly<{
  rows: readonly Readonly<{ label: string; value: string }>[];
  /** "By day", "By week" or "By month". */
  by: string;
  breakdown: readonly Readonly<{ label: string; value: string | null }>[];
  source: string;
  coverage: string;
}>;

/** A step to try, with the card whose numbers suggested it. */
export type NextStep = Readonly<{
  text: string;
  icon: "moon" | "clock" | "walk" | "plate" | "sun";
  from: "sleep" | "rhythm" | "activity" | "intro";
  fromTitle: string;
}>;

/** How long a card stays before moving on (spec §3): the guess waits for its answer. */
export type CardTiming = "text" | "chart" | "flight" | "guess" | "motion";

/** One average speed: total distance over total moving time, so a long walk counts for more. */
export type PaceAverage = Readonly<{ kmh: number; count: number; km: number }>;

export type Receipt = Readonly<{
  label: string;
  category: "sleep" | "heart" | "hrv" | "steps";
  hero: string;
  unit: string;
  bars: Bars;
}>;

type CardBody =
  | Readonly<{ kind: "intro"; dates: string }>
  | Readonly<{
      kind: "headline";
      /** Against the person's own stretch before, never a population norm. */
      comparison: string | null;
      /** The giant number and what follows it: "5" · "of 7 nights over 7 h". */
      count: Readonly<{ value: number; rest: string }> | null;
      /** One dot per night, lit when it reached 7 h; null for a night with no data. */
      nights: readonly (boolean | null)[];
    }>
  | Readonly<{
      kind: "guess";
      question: string;
      options: readonly Readonly<{ label: string; reveal: string }>[];
      answer: number;
    }>
  | Readonly<{
      kind: "sleep";
      stages: NightStages | null;
      score: SleepScore | null;
      sentence: string;
    }>
  | Readonly<{
      kind: "heart";
      resting: Readonly<{ now: number; before: number | null }>;
      hrv: Readonly<{ now: number; before: number | null }>;
      hrvSeries: readonly (number | null)[];
      sentence: string;
    }>
  | Readonly<{
      kind: "activity";
      bars: Bars;
      hero: string;
      /** What the hero counts: "steps", or "min" for a device with no steps. */
      heroUnit: "steps" | "min";
      /** The bars' caption, which names the same measure as the hero. */
      caption: string;
      sentence: string;
    }>
  | Readonly<{
      kind: "trail";
      walks: number;
      km: number;
      /** The latest walk, for the flight down to it: "6.2 km · 1 h 12 min". */
      latest: string;
      /** The latest walk's points, from the data; null when it has none. */
      route: WalkRoute | null;
      /**
       * Whether a saved or shared picture may draw the (trimmed) route. True
       * for the synthetic walk; real walks start hidden (real-data step 5).
       */
      locationInShares: boolean;
      /** True when the route came from imported GPX files; absent for the synthetic walk. */
      imported?: true;
    }>
  | Readonly<{
      kind: "pace";
      /** Average walking speed over the period's walks; null when there were none. */
      walk: PaceAverage | null;
      /** Average running speed over its runs; null when there were none. */
      run: PaceAverage | null;
      sentence: string;
      /** The demo body's clips in order: a walk, then a run, for the speeds there are. */
      clips: readonly ("walk" | "run")[];
    }>
  | Readonly<{
      kind: "rhythm";
      persona: string;
      sentence: string;
      /** The last fourteen bedtimes at most, minutes after 18:00, for the kit's C13. */
      bedtimes: readonly (number | null)[];
      readouts: readonly (string | null)[];
      usual: string;
      last: string;
      /** Where the bars start, half an hour before the earliest bedtime. */
      floor: number;
    }>
  | Readonly<{ kind: "movers"; movers: readonly Mover[] }>
  | Readonly<{ kind: "receipts"; receipts: readonly Receipt[] }>
  | Readonly<{ kind: "steps"; steps: readonly NextStep[] }>
  | Readonly<{
      kind: "share";
      lines: readonly string[];
      /** The three numbers that matter, each in its category's colour. */
      stats: readonly Readonly<{ label: string; value: string; accent: RecapAccent }>[];
      /** The rhythm label, when the period has one. */
      persona: string | null;
    }>;

export type RecapCardKind = CardBody["kind"];

/** What a card saves and copies, and the title its file is named after. */
export const savedOf = (
  card: Readonly<{
    share: ShareText;
    title: string;
    saved?: { share: ShareText; title: string };
  }>,
): Readonly<{ share: ShareText; title: string }> =>
  card.saved ?? { share: card.share, title: card.title };

type Built = CardBody &
  Readonly<{
    /** Stable id for links and the card list: the kind. */
    id: RecapCardKind;
    /** Its title in the card list and for screen readers. */
    title: string;
    /** The card's words as the screen shows them, and as Save draws them on your own recap. */
    share: ShareText;
    /**
     * On a subject's recap, what Save draws, Copy text copies and the saved
     * file is named after: the same words naming no one ("They slept…"), so
     * their name stays on the screen. Read it through `savedOf`.
     */
    saved?: Readonly<{ share: ShareText; title: string }>;
    receipt: ReceiptSheet | null;
    timing: CardTiming;
  }>;

/** The kit category whose colour a card takes as its one accent (docs/brand.md). */
export type RecapAccent = "sleep" | "heart" | "activity" | "vitals" | "none";

export type RecapCard = Built &
  Readonly<{
    accent: RecapAccent;
  }>;

export type Recap = Readonly<{
  /** Whose recap it is, which its words follow. */
  viewer: RecapViewer;
  period: RecapPeriod;
  periodWord: string;
  cards: readonly RecapCard[];
}>;

// ─── small numbers ─────────────────────────────────────────────────────────

const hoursMinutes = (minutes: number): string => formatDuration(Math.max(0, minutes));

const present = (values: readonly (number | null)[]): number[] =>
  values.filter((value): value is number => value !== null);

const mean = (values: readonly (number | null)[]): number | null => {
  const some = present(values);
  return some.length === 0 ? null : some.reduce((a, b) => a + b, 0) / some.length;
};

const spread = (values: readonly number[]): number => {
  const m = mean(values) ?? 0;
  return Math.sqrt(values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length);
};

/** Minutes after 18:00 as a clock, "23:05". */
const eveningClock = (minutes: number): string => {
  const total = (18 * 60 + Math.round(minutes)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// "16 Oct" and "Oct" from the shared month table, not from ICU: bun on
// macOS and on Linux carry different ICU, which spell September "Sept" or
// "Sep", so the same recap would read differently on each.
const SHORT = {
  format: (date: Date): string => formatDate(date.toISOString().slice(0, 10), "short"),
};
const MONTH = { format: (date: Date): string => SHORT.format(date).split(" ")[1] ?? "" };
const dateOf = (day: string) => new Date(`${day}T12:00:00Z`);

/** How `bucketed` groups a stretch of days: by day, by week or by month. */
export const bucketOf = (days: number): "day" | "week" | "month" =>
  days <= 7 ? "day" : days > 49 ? "month" : "week";

/** Up to seven buckets: one per day for a week or less, else per week or per month. */
const bucketed = (
  days: readonly RecapDay[],
  pick: (day: RecapDay) => number | null,
  readout: (label: string, value: number) => string,
): Bars => {
  if (bucketOf(days.length) === "day") {
    const letters = days.map((day) =>
      new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" }).format(
        dateOf(day.date),
      ),
    );
    const values = days.map(pick);
    return {
      values,
      letters,
      readouts: values.map((value, i) =>
        value === null ? null : readout(SHORT.format(dateOf(days[i]!.date)), value),
      ),
      average: mean(values),
    };
  }
  const byMonth = bucketOf(days.length) === "month";
  const groups = new Map<string, RecapDay[]>();
  days.forEach((day, i) => {
    const key = byMonth
      ? day.date.slice(0, 7)
      : String(Math.floor((days.length - 1 - i) / 7));
    groups.set(key, [...(groups.get(key) ?? []), day]);
  });
  // Weeks count back from the last day, so the first can be a stub of a
  // day or two: leave it off, so every week bar covers seven days.
  const whole = [...groups.entries()].filter(
    ([, group], i, all) => byMonth || group.length === 7 || all.length === 1 || i > 0,
  );
  const entries = whole.slice(-7);
  const values = entries.map(([, group]) => {
    const value = mean(group.map(pick));
    return value === null ? null : Math.round(value);
  });
  const labels = entries.map(([key, group]) =>
    byMonth
      ? MONTH.format(dateOf(`${key}-15`))
      : `Week of ${SHORT.format(dateOf(group[0]!.date))}`,
  );
  return {
    values,
    // What each bar is, on its own: the month ("Oct") or the week's first day ("30 Sep").
    letters: entries.map(([key, group]) =>
      byMonth ? MONTH.format(dateOf(`${key}-15`)) : SHORT.format(dateOf(group[0]!.date)),
    ),
    readouts: values.map((value, i) =>
      value === null ? null : readout(labels[i]!, value),
    ),
    // Over every day, the stub too, so it matches the period's own average.
    average: mean(days.map(pick)),
  };
};

// ─── the cards ─────────────────────────────────────────────────────────────

/** Each card keeps its category colour whatever the period: sleep is always its area colour. */
const ACCENT: Readonly<Record<RecapCardKind, RecapAccent>> = {
  intro: "none",
  headline: "sleep",
  guess: "sleep",
  sleep: "sleep",
  heart: "heart",
  activity: "activity",
  trail: "activity",
  pace: "activity",
  rhythm: "sleep",
  movers: "vitals",
  receipts: "none",
  steps: "none",
  share: "none",
};

/** What each marker is called and how it is read. */
const MARKERS = [
  { key: "sleepMinutes", label: "Sleep", unit: "min", min: 5 },
  { key: "restingHr", label: "Resting heart rate", unit: "bpm", min: 1 },
  { key: "hrvMs", label: "HRV", unit: "ms", min: 1 },
  { key: "steps", label: "Steps", unit: "steps", min: 250 },
  { key: "activeMinutes", label: "Active minutes", unit: "min", min: 3 },
  { key: "glucoseInRange", label: "Glucose in range", unit: "%", min: 1 },
] as const satisfies readonly Readonly<{
  key: keyof RecapDay;
  label: string;
  unit: string;
  min: number;
}>[];

const valueWord = (value: number, unit: string): string =>
  unit === "min" && value >= 60
    ? hoursMinutes(Math.round(value))
    : unit === "steps"
      ? formatNumber(Math.round(value), 0)
      : `${formatNumber(Math.round(value), 0)} ${unit === "%" ? "%" : unit}`;

const changeWord = (value: number, unit: string): string =>
  unit === "steps"
    ? formatNumber(Math.abs(value), 0)
    : unit === "min" && Math.abs(value) >= 60
      ? hoursMinutes(Math.abs(value))
      : `${formatNumber(Math.abs(value), 0)} ${unit === "%" ? (Math.round(Math.abs(value)) === 1 ? "point" : "points") : unit}`;

/** A change with what it is per: "317 steps a day", "12 min a night". */
const PER: Readonly<Partial<Record<keyof RecapDay, string>>> = {
  steps: " steps a day",
  sleepMinutes: " a night",
  activeMinutes: " a day",
};

const movers = (
  now: readonly RecapDay[],
  before: readonly RecapDay[],
  against: string,
): Mover[] =>
  MARKERS.flatMap((marker) => {
    const a = mean(now.map((day) => day[marker.key]));
    const b = mean(before.map((day) => day[marker.key]));
    if (a === null || b === null || b === 0) return [];
    const delta = a - b;
    if (Math.abs(delta) < marker.min) return [];
    return [
      {
        marker,
        weight: Math.abs(delta) / Math.abs(b),
        mover: {
          label: marker.label,
          sentence: COPY.moved(marker.label, delta > 0, changeWord(delta, marker.unit)),
          line: COPY.movedLine(
            delta > 0,
            `${changeWord(delta, marker.unit)}${PER[marker.key] ?? ""}`,
            against,
          ),
          fromTo: `${valueWord(b, marker.unit)} → ${valueWord(a, marker.unit)}`,
          rise: delta > 0,
          private: marker.key === "glucoseInRange",
        },
      },
    ];
  })
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 3)
    .map((one) => one.mover);

/** A light label from what the card shows: when lights go out, and how steadily. */
const persona = (beds: readonly number[]) => {
  const bed = mean(beds) ?? 0;
  const steady = spread(beds) < 40;
  if (!steady) return COPY.persona.shifting;
  if (bed < 270) return COPY.persona.earlyToBed;
  if (bed >= 330) return COPY.persona.nightOwl;
  return COPY.persona.steady;
};

/**
 * Two or three things to try, each set off by the person's own numbers
 * against their own earlier days, never a fixed target. With no earlier days
 * to compare, only the general ones.
 */
const nextSteps = (
  COPY: RecapCopy,
  now: readonly RecapDay[],
  before: readonly RecapDay[],
): NextStep[] => {
  const was = (pick: (day: RecapDay) => number | null) => mean(before.map(pick));
  const is = (pick: (day: RecapDay) => number | null) => mean(now.map(pick));
  const lower = (pick: (day: RecapDay) => number | null) => {
    const [a, b] = [is(pick), was(pick)];
    return a !== null && b !== null && a < b;
  };
  const bedsNow = present(now.map((day) => day.bedtime));
  const bedsBefore = present(before.map((day) => day.bedtime));
  const t = COPY.cardTitle;
  const candidates: readonly (NextStep | null)[] = [
    lower((day) => day.sleepMinutes)
      ? { text: COPY.tip.earlier, icon: "moon", from: "sleep", fromTitle: t.sleep }
      : null,
    bedsNow.length >= 5 && bedsBefore.length >= 5 && spread(bedsNow) > spread(bedsBefore)
      ? { text: COPY.tip.sameWake, icon: "clock", from: "rhythm", fromTitle: t.rhythm }
      : null,
    lower((day) => day.steps)
      ? { text: COPY.tip.walk, icon: "walk", from: "activity", fromTitle: t.activity }
      : null,
    now.some((day) => day.glucoseInRange !== null)
      ? {
          text: COPY.tip.mealWalk,
          icon: "plate",
          from: "activity",
          fromTitle: t.activity,
        }
      : null,
    bedsNow.length >= 5
      ? { text: COPY.tip.daylight, icon: "sun", from: "rhythm", fromTitle: t.rhythm }
      : { text: COPY.tip.daylight, icon: "sun", from: "intro", fromTitle: t.intro },
    { text: COPY.tip.keep, icon: "clock", from: "intro", fromTitle: t.intro },
  ];
  return candidates.filter((tip): tip is NextStep => tip !== null).slice(0, 3);
};

export type LastNight = Readonly<{
  stages: NightStages | null;
  score: SleepScore | null;
}>;

// ─── receipts ──────────────────────────────────────────────────────────────

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** Per day up to ten days, per week up to a month, per month beyond; gaps stay null. */
const breakdownOf = (
  days: readonly RecapDay[],
  pick: (day: RecapDay) => number | null,
  format: (value: number) => string,
  reduce: "mean" | "sum" = "mean",
): Pick<ReceiptSheet, "by" | "breakdown"> => {
  const by = days.length <= 10 ? "day" : days.length <= 31 ? "week" : "month";
  const groups = new Map<string, RecapDay[]>();
  days.forEach((day, i) => {
    const key =
      by === "day"
        ? day.date
        : by === "week"
          ? String(Math.floor((days.length - 1 - i) / 7))
          : day.date.slice(0, 7);
    groups.set(key, [...(groups.get(key) ?? []), day]);
  });
  return {
    by: COPY.receipt.by[by],
    breakdown: [...groups.entries()].map(([key, group]) => {
      const values = present(group.map(pick));
      const value =
        values.length === 0
          ? null
          : reduce === "sum"
            ? values.reduce((a, b) => a + b, 0)
            : values.reduce((a, b) => a + b, 0) / values.length;
      const label =
        by === "day"
          ? WEEKDAY.format(dateOf(key))
          : by === "week"
            ? group.length === 7
              ? `Week of ${SHORT.format(dateOf(group[0]!.date))}`
              : // A stub of a few days before the whole weeks: its dates, not a week.
                [group[0]!, group.at(-1)!]
                  .map((day) => SHORT.format(dateOf(day.date)))
                  .filter((label, i, both) => i === 0 || label !== both[0])
                  .join(" – ")
            : MONTH.format(dateOf(`${key}-15`));
      return { label, value: value === null ? null : format(value) };
    }),
  };
};

const coverageOf = (
  days: readonly RecapDay[],
  pick: (day: RecapDay) => number | null,
  noun: "nights" | "days",
): string => COPY.receipt.coverage(present(days.map(pick)).length, days.length, noun);

// ─── the story ─────────────────────────────────────────────────────────────

const countWord = (delta: number, noun: string, against: string): string =>
  delta === 0
    ? COPY.sameAs(against)
    : COPY.moreOrFewer(Math.abs(delta), delta > 0, noun, against);

/**
 * The story for a period. `history` is every day there is, oldest first;
 * `lastNight` is the latest night's stages from the replay, which the sleep
 * card draws. Short periods tell a short story: a day has six cards, six
 * months twelve. Every comparison is with the person's own earlier days.
 */
export const buildRecap = (
  history: readonly RecapDay[],
  period: RecapPeriod,
  lastNight: LastNight = { stages: null, score: null },
  /** The route of a walk day, when the data has one. */
  routeOf: (day: RecapDay) => WalkRoute | null = () => null,
  /** Where a person's own numbers came from (e.g. "Oura"); the demo ring by default. */
  source: string = COPY.receipt.source.ring,
  /** Whose recap it is: yours by default, or a subject's, named on screen only. */
  viewer: RecapViewer = OWN_RECAP,
): Recap => {
  const build = (one: RecapViewer) =>
    storyOf(recapCopy(one), history, period, lastNight, routeOf, source);
  const shown = { ...build(viewer), viewer };
  if (viewer.kind === "own" || viewer.name === null) return shown;
  // The same story without the name, for what a card saves or copies.
  const unnamed = build(UNNAMED_SUBJECT).cards;
  return {
    ...shown,
    cards: shown.cards.map((card) => {
      const plain = unnamed.find((one) => one.id === card.id);
      return plain
        ? { ...card, saved: { share: plain.share, title: plain.title } }
        : card;
    }),
  };
};

/** True when a recap has no card drawn from data: only its opening, tips and closing. */
export const recapIsEmpty = (recap: Pick<Recap, "cards">): boolean =>
  recap.cards.every(
    (card) => card.kind === "intro" || card.kind === "steps" || card.kind === "share",
  );

const storyOf = (
  COPY: RecapCopy,
  history: readonly RecapDay[],
  period: RecapPeriod,
  lastNight: LastNight,
  routeOf: (day: RecapDay) => WalkRoute | null,
  source: string,
): Omit<Recap, "viewer"> => {
  const length = PERIOD_DAYS[period];
  const days = history.slice(-length);
  const earlier = history.slice(-2 * length, -length);
  const short = length === 1;
  const long = length >= 30;
  // Long periods have no equal stretch before them: their first month against their last.
  // Compare with the person's own earlier days only when that stretch is
  // whole: the equal stretch before, or for a long period its first month
  // against its last (never overlapping). Otherwise there is no comparison.
  const [now, before]: readonly [readonly RecapDay[], readonly RecapDay[]] =
    earlier.length === length
      ? [days, earlier]
      : days.length >= 60
        ? [days.slice(-30), days.slice(0, 30)]
        : [days, []];
  const against =
    earlier.length === length
      ? COPY.againstPrevious(length)
      : days.length >= 60
        ? COPY.againstFirstMonth
        : "";
  const word = COPY.periodWord[period];
  const first = days[0]?.date;
  const last = days.at(-1)?.date;
  const cards: Built[] = [];
  const asleep = (day: RecapDay) => day.sleepMinutes;
  const ring = source;

  cards.push({
    id: "intro",
    kind: "intro",
    title: COPY.title,
    dates:
      first && last
        ? first === last
          ? SHORT.format(dateOf(last))
          : `${SHORT.format(dateOf(first))} – ${SHORT.format(dateOf(last))}`
        : "",
    // The footer already says "not clinical advice": the line gives the dates.
    share: {
      kicker: COPY.title,
      big: `${word.charAt(0).toUpperCase()}${word.slice(1)}`,
      line:
        first && last && first !== last
          ? `${SHORT.format(dateOf(first))} – ${SHORT.format(dateOf(last))}`
          : "",
    },
    receipt: null,
    timing: "text",
  });

  const sleeps = present(days.map(asleep));
  if (sleeps.length > 0) {
    const average = mean(sleeps) ?? 0;
    const over = sleeps.filter((m) => m >= 420).length;
    const sleepReceipt: ReceiptSheet = {
      rows: [
        { label: COPY.receipt.averageAsleep, value: hoursMinutes(Math.round(average)) },
        { label: COPY.receipt.nightsOver, value: `${over} of ${sleeps.length}` },
        { label: COPY.receipt.sevenHours, value: COPY.receipt.sevenHoursSource },
        ...(lastNight.stages
          ? [
              {
                label: COPY.receipt.deepLastNight,
                value: hoursMinutes(Math.round(lastNight.stages.minutes.deep)),
              },
            ]
          : []),
      ],
      ...breakdownOf(days, asleep, (v) => hoursMinutes(Math.round(v))),
      source: ring,
      coverage: coverageOf(days, asleep, "nights"),
    };

    // The opening total, with its comparison against the person's own days.
    const previous = present(before.map(asleep));
    const comparison = short
      ? (() => {
          const week = present(history.slice(-8, -1).map(asleep));
          const usual = mean(week);
          if (usual === null) return null;
          const delta = Math.round(sleeps[0]! - usual);
          return delta === 0
            ? COPY.sameAs(COPY.againstWeek)
            : COPY.minutesMoreOrLess(Math.abs(delta), delta > 0, COPY.againstWeek);
        })()
      : previous.length === 0
        ? null
        : countWord(
            over - previous.filter((m) => m >= 420).length,
            "nights",
            earlier.length === length
              ? COPY.againstPrevious(length)
              : COPY.againstFirstMonth,
          );
    const big = short ? hoursMinutes(sleeps[0]!) : COPY.nightsOver(over, sleeps.length);
    const count = short ? null : { value: over, rest: COPY.ofNightsOver(sleeps.length) };
    const nightDots = days.map((day) =>
      day.sleepMinutes === null ? null : day.sleepMinutes >= 420,
    );
    cards.push({
      id: "headline",
      kind: "headline",
      title: COPY.cardTitle.headline,
      comparison: earlier.length === length || short ? comparison : null,
      count,
      nights: short || days.length > 31 ? [] : nightDots,
      share: {
        kicker: word,
        big,
        line: short ? COPY.sleptLastNight : COPY.overSeven,
      },
      receipt: sleepReceipt,
      timing: "text",
    });

    // One guess before the reveal (spec §2): which night was the longest?
    const nights = days.filter((day) => day.sleepMinutes !== null);
    if (!short && nights.length >= 3) {
      const byLength = [...nights].sort(
        (a, b) => (b.sleepMinutes ?? 0) - (a.sleepMinutes ?? 0),
      );
      const picks = [
        byLength[0]!,
        byLength[Math.floor(byLength.length / 2)]!,
        byLength.at(-1)!,
      ]
        .filter((day, i, all) => all.findIndex((one) => one.date === day.date) === i)
        .sort((a, b) => a.date.localeCompare(b.date));
      cards.push({
        id: "guess",
        kind: "guess",
        title: COPY.cardTitle.guess,
        question: COPY.guessQuestion,
        options: picks.map((day) => ({
          label: WEEKDAY.format(dateOf(day.date)),
          reveal: hoursMinutes(day.sleepMinutes ?? 0),
        })),
        answer: picks.findIndex((day) => day.date === byLength[0]!.date),
        share: {
          kicker: COPY.cardTitle.guess,
          big: WEEKDAY.format(dateOf(byLength[0]!.date)),
          line: COPY.longestNight(hoursMinutes(byLength[0]!.sleepMinutes ?? 0)),
        },
        receipt: null,
        timing: "guess",
      });
    }

    const sentence = short
      ? COPY.sleptLastNight
      : COPY.averageSleep(
          lastNight.stages
            ? hoursMinutes(Math.round(lastNight.stages.minutes.deep))
            : null,
        );
    cards.push({
      id: "sleep",
      kind: "sleep",
      title: COPY.cardTitle.sleep,
      stages: lastNight.stages,
      score: null,
      sentence,
      share: {
        kicker: COPY.cardTitle.sleep,
        big: hoursMinutes(Math.round(average)),
        line: sentence,
      },
      receipt: sleepReceipt,
      timing: lastNight.stages ? "chart" : "text",
    });
  }

  const restNow = mean(days.map((day) => day.restingHr));
  const hrvNow = mean(days.map((day) => day.hrvMs));
  if (restNow !== null && hrvNow !== null) {
    const restBefore = mean(before.map((day) => day.restingHr));
    const hrvBefore = mean(before.map((day) => day.hrvMs));
    const hrvChange =
      hrvBefore === null
        ? null
        : Math.round(mean(now.map((d) => d.hrvMs)) ?? 0) - Math.round(hrvBefore);
    const restChange =
      restBefore === null
        ? null
        : Math.round(mean(now.map((d) => d.restingHr)) ?? 0) - Math.round(restBefore);
    const sentence = COPY.heart(restChange, hrvChange, against);
    cards.push({
      id: "heart",
      kind: "heart",
      title: COPY.cardTitle.heart,
      resting: {
        now: Math.round(restNow),
        before: restBefore === null ? null : Math.round(restBefore),
      },
      hrv: {
        now: Math.round(hrvNow),
        before: hrvBefore === null ? null : Math.round(hrvBefore),
      },
      hrvSeries: bucketed(
        days,
        (day) => day.hrvMs,
        () => "",
      ).values,
      sentence,
      share: {
        kicker: COPY.cardTitle.heart,
        big: `${Math.round(restNow)} bpm`,
        line: sentence,
      },
      receipt: {
        rows: [
          { label: COPY.receipt.resting, value: `${Math.round(restNow)} bpm` },
          { label: COPY.receipt.hrv, value: `${Math.round(hrvNow)} ms` },
          ...(restBefore === null
            ? []
            : [
                {
                  label: COPY.receipt.restingBefore(against),
                  value: `${Math.round(restBefore)} bpm`,
                },
              ]),
        ],
        ...breakdownOf(
          days,
          (day) => day.restingHr,
          (v) => `${Math.round(v)} bpm`,
        ),
        source: ring,
        coverage: coverageOf(days, (day) => day.restingHr, "nights"),
      },
      timing: "chart",
    });
  }

  const stepsAvg = mean(days.map((day) => day.steps));
  const activeAvg = mean(days.map((day) => day.activeMinutes));
  if (stepsAvg !== null) {
    const active = activeAvg ?? 0;
    const hero = formatNumber(Math.round(stepsAvg), 0);
    const sentence = COPY.activity(Math.round(active));
    cards.push({
      id: "activity",
      kind: "activity",
      title: COPY.cardTitle.activity,
      bars: bucketed(
        days,
        (day) => day.steps,
        (label, value) => `${label} · ${formatNumber(value, 0)} steps`,
      ),
      hero,
      heroUnit: "steps",
      caption: COPY.stepsCaption,
      sentence,
      share: { kicker: COPY.cardTitle.activity, big: hero, line: sentence },
      receipt: {
        rows: [
          { label: COPY.receipt.steps, value: hero },
          { label: COPY.receipt.active, value: `${Math.round(active)} min` },
        ],
        ...breakdownOf(
          days,
          (day) => day.steps,
          (v) => formatNumber(Math.round(v), 0),
        ),
        source: ring,
        coverage: coverageOf(days, (day) => day.steps, "days"),
      },
      timing: "chart",
    });
  } else if (activeAvg !== null) {
    // A device with no steps (WHOOP): the card stands on active minutes.
    const hero = formatNumber(Math.round(activeAvg), 0);
    const sentence = COPY.activeOnly;
    cards.push({
      id: "activity",
      kind: "activity",
      title: COPY.cardTitle.activity,
      bars: bucketed(
        days,
        (day) => day.activeMinutes,
        (label, value) => `${label} · ${formatNumber(value, 0)} min`,
      ),
      hero,
      heroUnit: "min",
      caption: COPY.activeCaption,
      sentence,
      share: { kicker: COPY.cardTitle.activity, big: `${hero} min`, line: sentence },
      receipt: {
        rows: [{ label: COPY.receipt.active, value: `${hero} min` }],
        ...breakdownOf(
          days,
          (day) => day.activeMinutes,
          (v) => `${formatNumber(Math.round(v), 0)} min`,
        ),
        source: ring,
        coverage: coverageOf(days, (day) => day.activeMinutes, "days"),
      },
      timing: "chart",
    });
  }

  const walks = present(days.map((day) => day.walkKm));
  if (!short && walks.length > 0) {
    const km = Math.round(walks.reduce((a, b) => a + b, 0) * 10) / 10;
    const lastWalk = days.findLast((day) => day.walkKm !== null);
    const latest = lastWalk
      ? COPY.latestWalk(
          formatNumber(lastWalk.walkKm ?? 0, 1),
          lastWalk.walkMinutes === null ? null : hoursMinutes(lastWalk.walkMinutes),
        )
      : "";
    const total = `${formatNumber(km, km < 100 ? 1 : 0)} km`;
    cards.push({
      id: "trail",
      kind: "trail",
      title: COPY.cardTitle.trail,
      walks: walks.length,
      km,
      latest,
      route: lastWalk ? routeOf(lastWalk) : null,
      locationInShares: true,
      share: {
        kicker: COPY.cardTitle.trail,
        big: total,
        line: COPY.walked(total, walks.length),
        ...(latest ? { detail: latest } : {}),
        pictureNote: COPY.routeTrimmed,
      },
      receipt: {
        rows: [
          { label: COPY.receipt.distance, value: total },
          { label: COPY.receipt.walks, value: String(walks.length) },
        ],
        ...breakdownOf(
          days,
          (day) => day.walkKm,
          (v) => `${formatNumber(v, 1)} km`,
          "sum",
        ),
        source: COPY.receipt.source.location,
        coverage: COPY.receipt.walkCoverage(walks.length, days.length),
      },
      timing: "flight",
    });
  }

  const moves = days.flatMap((day) => day.onFoot ?? []);
  const averageOf = (kind: "walk" | "run"): PaceAverage | null => {
    const some = moves.filter((move) => move.kind === kind && move.minutes > 0);
    const km = some.reduce((sum, move) => sum + move.km, 0);
    const minutes = some.reduce((sum, move) => sum + move.minutes, 0);
    return some.length === 0 || minutes <= 0
      ? null
      : { kmh: Math.round((km / (minutes / 60)) * 10) / 10, count: some.length, km };
  };
  const walkPace = averageOf("walk");
  const runPace = averageOf("run");
  if (walkPace !== null || runPace !== null) {
    const kmh = (pace: PaceAverage | null) =>
      pace === null ? null : COPY.kmh(formatNumber(pace.kmh, 1));
    const sentence = COPY.pace(kmh(walkPace), kmh(runPace));
    const sources = new Set(moves.map((move) => move.source));
    const dayKmh = (kind: "walk" | "run") => (day: RecapDay) => {
      const some = (day.onFoot ?? []).filter((move) => move.kind === kind);
      const minutes = some.reduce((sum, move) => sum + move.minutes, 0);
      return minutes <= 0
        ? null
        : some.reduce((sum, move) => sum + move.km, 0) / (minutes / 60);
    };
    const paceBreakdown = (kind: "walk" | "run") => {
      const breakdown = breakdownOf(days, dayKmh(kind), (v) =>
        COPY.kmh(formatNumber(v, 1)),
      );
      return { ...breakdown, by: COPY.receipt.paceBy(breakdown.by, kind) };
    };
    cards.push({
      id: "pace",
      kind: "pace",
      title: COPY.cardTitle.pace,
      walk: walkPace,
      run: runPace,
      sentence,
      clips: [
        ...(walkPace === null ? [] : (["walk"] as const)),
        ...(runPace === null ? [] : (["run"] as const)),
      ],
      share: {
        kicker: COPY.cardTitle.pace,
        big: kmh(walkPace) ?? kmh(runPace) ?? "",
        line: sentence,
      },
      receipt: {
        rows: [
          ...(walkPace === null
            ? []
            : [
                { label: COPY.receipt.walkingSpeed, value: kmh(walkPace)! },
                { label: COPY.receipt.walks, value: String(walkPace.count) },
              ]),
          ...(runPace === null
            ? []
            : [
                { label: COPY.receipt.runningSpeed, value: kmh(runPace)! },
                { label: COPY.receipt.runs, value: String(runPace.count) },
              ]),
        ],
        ...paceBreakdown(walkPace === null ? "run" : "walk"),
        source: [
          ...(sources.has("demo") ? [COPY.receipt.source.demoPace] : []),
          ...(sources.has("gpx") ? [COPY.receipt.source.gpx] : []),
          ...(sources.has("whoop") ? [COPY.receipt.source.whoopPace] : []),
        ].join(" · "),
        coverage: COPY.receipt.paceCoverage(
          walkPace?.count ?? 0,
          runPace?.count ?? 0,
          sources.has("whoop"),
        ),
      },
      timing: "motion",
    });
  }

  const beds = present(days.map((day) => day.bedtime));
  const recentBeds = present(days.slice(-14).map((day) => day.bedtime));
  if (beds.length >= 5 && recentBeds.length > 0) {
    const name = persona(beds);
    const usual = eveningClock(mean(beds) ?? 0);
    const sentence = COPY.rhythm(usual, Math.round(spread(beds)));
    const recent = days.slice(-14);
    const lastBed = present(recent.map((day) => day.bedtime)).at(-1) ?? 0;
    cards.push({
      id: "rhythm",
      kind: "rhythm",
      title: COPY.cardTitle.rhythm,
      persona: name,
      sentence,
      bedtimes: recent.map((day) => day.bedtime),
      readouts: recent.map((day) =>
        day.bedtime === null
          ? null
          : `${SHORT.format(dateOf(day.date))} · ${eveningClock(day.bedtime)}`,
      ),
      usual,
      last: eveningClock(lastBed),
      floor: Math.max(0, Math.min(...recentBeds) - 30),
      share: { kicker: COPY.cardTitle.rhythm, big: name, line: sentence },
      receipt: {
        rows: [
          { label: COPY.receipt.usualBed, value: usual },
          { label: COPY.receipt.spread, value: `${Math.round(spread(beds))} min` },
        ],
        ...breakdownOf(days, (day) => day.bedtime, eveningClock),
        source: ring,
        coverage: coverageOf(days, (day) => day.bedtime, "nights"),
      },
      timing: "chart",
    });
  }

  const moved = length > 10 ? movers(now, before, against) : [];
  if (moved.length > 0) {
    const open = moved.find((one) => !one.private);
    cards.push({
      id: "movers",
      kind: "movers",
      title: COPY.cardTitle.movers,
      movers: moved,
      share: {
        kicker: COPY.cardTitle.movers,
        big: open?.label ?? COPY.cardTitle.movers,
        line: open?.line ?? "",
      },
      receipt: {
        rows: moved.map((one) => ({ label: one.label, value: one.fromTo })),
        by: COPY.receipt.by.compared,
        breakdown: [],
        source: moved.some((one) => one.private)
          ? `${ring} · ${COPY.receipt.source.sensor}`
          : ring,
        coverage: against,
      },
      timing: "text",
    });
  }

  if (long) {
    const receipt = (
      label: string,
      category: Receipt["category"],
      unit: string,
      pick: (day: RecapDay) => number | null,
      format: (value: number) => string,
    ): Receipt | null => {
      const bars = bucketed(days, pick, (month, value) => `${month} · ${format(value)}`);
      return present(bars.values).length < 2
        ? null
        : {
            label,
            category,
            unit,
            hero: bars.average === null ? "" : format(Math.round(bars.average)),
            bars,
          };
    };
    const receipts = [
      receipt("Sleep", "sleep", "", asleep, hoursMinutes),
      receipt(
        "Steps",
        "steps",
        "",
        (d) => d.steps,
        (v) => formatNumber(v, 0),
      ),
    ].filter((one): one is Receipt => one !== null);
    if (receipts.length > 0) {
      cards.push({
        id: "receipts",
        kind: "receipts",
        title: COPY.cardTitle.receipts,
        receipts,
        share: {
          kicker: COPY.cardTitle.receipts,
          big: receipts.map((one) => one.hero).join(" · "),
          line: COPY.receiptsLine(bucketOf(days.length)),
        },
        receipt: {
          rows: receipts.map((one) => ({ label: one.label, value: one.hero })),
          ...breakdownOf(days, asleep, (v) => hoursMinutes(Math.round(v))),
          source: ring,
          coverage: coverageOf(days, asleep, "nights"),
        },
        timing: "chart",
      });
    }
  }

  if (!short) {
    const steps = nextSteps(COPY, now, before);
    cards.push({
      id: "steps",
      kind: "steps",
      title: COPY.cardTitle.steps,
      steps,
      share: {
        kicker: COPY.cardTitle.steps,
        big: steps[0]?.text ?? "",
        line: COPY.oneIdea,
      },
      receipt: null,
      timing: "text",
    });
  }

  const summary = cards.flatMap((card) =>
    card.kind === "headline" || card.kind === "rhythm"
      ? [card.share.big]
      : card.kind === "activity"
        ? [
            card.heroUnit === "steps"
              ? COPY.stepsADay(card.hero)
              : COPY.activeADay(card.hero),
          ]
        : card.kind === "trail"
          ? [card.share.line]
          : [],
  );
  const stats = cards.flatMap(
    (card): Readonly<{ label: string; value: string; accent: RecapAccent }>[] =>
      card.kind === "headline" && card.count
        ? [
            {
              label: COPY.stat.nights,
              value: `${card.count.value}/${present(days.map(asleep)).length}`,
              accent: "sleep",
            },
          ]
        : card.kind === "heart"
          ? [{ label: COPY.stat.resting, value: `${card.resting.now}`, accent: "heart" }]
          : card.kind === "activity"
            ? [{ label: COPY.stat.steps, value: card.hero, accent: "activity" }]
            : [],
  );
  cards.push({
    id: "share",
    kind: "share",
    title: COPY.cardTitle.share,
    lines: summary,
    stats: stats.slice(0, 3),
    persona: cards.find((card) => card.kind === "rhythm")?.share.big ?? null,
    share: {
      kicker: `${COPY.title} · ${word}`,
      big: summary[0] ?? word,
      line: COPY.notMedical,
    },
    receipt: null,
    timing: "text",
  });

  return {
    period,
    periodWord: word,
    cards: cards.map((card): RecapCard => ({ ...card, accent: ACCENT[card.kind] })),
  };
};
