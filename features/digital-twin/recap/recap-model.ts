// The kit's index is a client module; its formatters are plain functions.
import { formatDuration } from "@/infrastructure/charts/kit/format";
import { formatNumber } from "@/infrastructure/format-measure";
import {
  type NightStages,
  type SleepScore,
} from "@/packages/query-tools/replay/sleep-cards";

import { RECAP_COPY as COPY } from "./recap-copy";
import { type RecapDay } from "./recap-demo";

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
export type ShareText = Readonly<{ kicker: string; big: string; line: string }>;

export type Bars = Readonly<{
  values: readonly (number | null)[];
  letters: readonly string[];
  readouts: readonly (string | null)[];
  average: number | null;
}>;

/** `rise`: the value went up. `better`: in the direction that usually counts as better. */
export type Mover = Readonly<{
  label: string;
  sentence: string;
  /** Before and now, written: "7 hr 39 min → 7 hr 25 min". */
  fromTo: string;
  rise: boolean;
  better: boolean;
}>;

export type Receipt = Readonly<{
  label: string;
  category: "sleep" | "heart" | "hrv" | "steps";
  hero: string;
  unit: string;
  bars: Bars;
}>;

type CardBody =
  | Readonly<{ kind: "intro"; dates: string }>
  | Readonly<{ kind: "headline" }>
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
  | Readonly<{ kind: "activity"; bars: Bars; hero: string; sentence: string }>
  | Readonly<{ kind: "trail"; walks: number; km: number }>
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
  | Readonly<{ kind: "steps"; steps: readonly string[] }>
  | Readonly<{ kind: "share"; lines: readonly string[] }>;

export type RecapCardKind = CardBody["kind"];

type Built = CardBody &
  Readonly<{
    /** Stable id for links and the card list: the kind. */
    id: RecapCardKind;
    /** Its title in the card list and for screen readers. */
    title: string;
    share: ShareText;
  }>;

export type RecapCard = Built &
  Readonly<{
    /** Which stage colour the card sits on, 1 to 6. */
    stage: number;
  }>;

export type Recap = Readonly<{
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

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dateOf = (day: string) => new Date(`${day}T12:00:00Z`);

/** Up to seven buckets: one per day for a week or less, else per week or per month. */
const bucketed = (
  days: readonly RecapDay[],
  pick: (day: RecapDay) => number | null,
  readout: (label: string, value: number) => string,
): Bars => {
  if (days.length <= 7) {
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
  const byMonth = days.length > 49;
  const groups = new Map<string, RecapDay[]>();
  days.forEach((day, i) => {
    const key = byMonth
      ? day.date.slice(0, 7)
      : String(Math.floor((days.length - 1 - i) / 7));
    groups.set(key, [...(groups.get(key) ?? []), day]);
  });
  const entries = [...groups.entries()].slice(-7);
  const values = entries.map(([, group]) => {
    const value = mean(group.map(pick));
    return value === null ? null : Math.round(value);
  });
  const labels = entries.map(([key, group]) =>
    byMonth
      ? MONTH.format(dateOf(`${key}-15`))
      : `w/c ${SHORT.format(dateOf(group[0]!.date))}`,
  );
  return {
    values,
    letters: entries.map(([key], i) =>
      byMonth ? MONTH.format(dateOf(`${key}-15`)).slice(0, 1) : String(i + 1),
    ),
    readouts: values.map((value, i) =>
      value === null ? null : readout(labels[i]!, value),
    ),
    average: mean(values),
  };
};

// ─── the cards ─────────────────────────────────────────────────────────────

/** Each card keeps its colour whatever the period: sleep is always the violet stage. */
const STAGE: Readonly<Record<RecapCardKind, number>> = {
  intro: 1,
  headline: 2,
  sleep: 3,
  heart: 4,
  activity: 5,
  trail: 6,
  rhythm: 1,
  movers: 2,
  receipts: 3,
  steps: 6,
  share: 1,
};

/** What each marker is called, how it is read and which way is the better way. */
const MARKERS = [
  { key: "sleepMinutes", label: "Sleep", up: true, unit: "min", min: 5 },
  { key: "restingHr", label: "Resting heart rate", up: false, unit: "bpm", min: 1 },
  { key: "hrvMs", label: "HRV", up: true, unit: "ms", min: 1 },
  { key: "steps", label: "Steps", up: true, unit: "steps", min: 250 },
  { key: "activeMinutes", label: "Active minutes", up: true, unit: "min", min: 3 },
  { key: "glucoseInRange", label: "Glucose in range", up: true, unit: "%", min: 1 },
] as const satisfies readonly Readonly<{
  key: keyof RecapDay;
  label: string;
  up: boolean;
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
    ? `${formatNumber(Math.abs(value), 0)} steps`
    : unit === "min" && Math.abs(value) >= 60
      ? hoursMinutes(Math.abs(value))
      : `${formatNumber(Math.abs(value), 0)} ${unit === "%" ? "points" : unit}`;

const movers = (now: readonly RecapDay[], before: readonly RecapDay[]): Mover[] =>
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
          fromTo: `${valueWord(b, marker.unit)} → ${valueWord(a, marker.unit)}`,
          rise: delta > 0,
          better: delta > 0 === marker.up,
        },
      },
    ];
  })
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 3)
    .map((one) => one.mover);

const persona = (beds: readonly number[], wakes: readonly number[]) => {
  const bed = mean(beds) ?? 0;
  const steady = spread(beds) < 40;
  const early = bed < 300 && (mean(wakes) ?? 0) < 420;
  if (steady && early) return COPY.persona.steadyEarly;
  if (steady) return bed >= 330 ? COPY.persona.steadyLate : COPY.persona.steady;
  return early ? COPY.persona.driftingEarly : COPY.persona.drifting;
};

const nextSteps = (days: readonly RecapDay[]): string[] => {
  const sleep = mean(days.map((day) => day.sleepMinutes));
  const steps = mean(days.map((day) => day.steps));
  const beds = present(days.map((day) => day.bedtime));
  const candidates: readonly (string | null)[] = [
    sleep !== null && sleep < 450 ? COPY.tip.earlier : null,
    beds.length >= 5 && spread(beds) >= 30 ? COPY.tip.sameWake : null,
    steps !== null && steps < 9000 ? COPY.tip.walk : null,
    days.some((day) => day.glucoseInRange !== null) ? COPY.tip.mealWalk : null,
    COPY.tip.daylight,
  ];
  return candidates.filter((tip): tip is string => tip !== null).slice(0, 3);
};

export type LastNight = Readonly<{
  stages: NightStages | null;
  score: SleepScore | null;
}>;

/**
 * The story for a period. `history` is every day there is, oldest first;
 * `lastNight` is the latest night's stages and score from the replay, which
 * the sleep card draws.
 */
export const buildRecap = (
  history: readonly RecapDay[],
  period: RecapPeriod,
  lastNight: LastNight = { stages: null, score: null },
): Recap => {
  const length = PERIOD_DAYS[period];
  const days = history.slice(-length);
  const earlier = history.slice(-2 * length, -length);
  // Long periods have no equal stretch before them: their first month against their last.
  const [now, before] =
    earlier.length === length ? [days, earlier] : [days.slice(-30), days.slice(0, 30)];
  const word = COPY.periodWord[period];
  const first = days[0]?.date;
  const last = days.at(-1)?.date;
  const cards: Built[] = [];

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
    share: { kicker: COPY.title, big: word, line: COPY.synthetic },
  });

  const sleeps = present(days.map((day) => day.sleepMinutes));
  if (sleeps.length > 0) {
    const big =
      sleeps.length === 1
        ? hoursMinutes(sleeps[0]!)
        : COPY.nightsOver(sleeps.filter((m) => m >= 420).length, sleeps.length);
    const line = sleeps.length === 1 ? COPY.sleptLastNight : COPY.overSeven;
    cards.push({
      id: "headline",
      kind: "headline",
      title: COPY.cardTitle.headline,
      share: { kicker: word, big, line },
    });
    const average = mean(sleeps) ?? 0;
    const sentence =
      sleeps.length === 1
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
      score: lastNight.score,
      sentence,
      share: {
        kicker: COPY.cardTitle.sleep,
        big: hoursMinutes(Math.round(average)),
        line: sentence,
      },
    });
  }

  const restNow = mean(days.map((day) => day.restingHr));
  const hrvNow = mean(days.map((day) => day.hrvMs));
  if (restNow !== null && hrvNow !== null) {
    const restBefore = mean(before.map((day) => day.restingHr));
    const hrvBefore = mean(before.map((day) => day.hrvMs));
    const sentence = COPY.heart(
      Math.round(hrvNow),
      hrvBefore === null
        ? null
        : Math.round(mean(now.map((d) => d.hrvMs)) ?? 0) - Math.round(hrvBefore),
    );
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
    });
  }

  const stepsAvg = mean(days.map((day) => day.steps));
  if (stepsAvg !== null) {
    const active = mean(days.map((day) => day.activeMinutes)) ?? 0;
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
      sentence,
      share: { kicker: COPY.cardTitle.activity, big: hero, line: sentence },
    });
  }

  const walks = present(days.map((day) => day.walkKm));
  if (walks.length > 0) {
    const km = Math.round(walks.reduce((a, b) => a + b, 0) * 10) / 10;
    cards.push({
      id: "trail",
      kind: "trail",
      title: COPY.cardTitle.trail,
      walks: walks.length,
      km,
      share: {
        kicker: COPY.cardTitle.trail,
        big: `${formatNumber(km, km < 100 ? 1 : 0)} km`,
        line: COPY.walks(walks.length),
      },
    });
  }

  const beds = present(days.map((day) => day.bedtime));
  const wakes = present(days.map((day) => day.wake));
  if (beds.length >= 5) {
    const name = persona(beds, wakes);
    const sentence = COPY.rhythm(eveningClock(mean(beds) ?? 0), Math.round(spread(beds)));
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
      usual: eveningClock(mean(beds) ?? 0),
      last: eveningClock(lastBed),
      floor: Math.max(0, Math.min(...present(recent.map((day) => day.bedtime))) - 30),
      share: { kicker: COPY.cardTitle.rhythm, big: name, line: sentence },
    });
  }

  const moved = movers(now, before);
  if (moved.length > 0) {
    cards.push({
      id: "movers",
      kind: "movers",
      title: COPY.cardTitle.movers,
      movers: moved,
      share: {
        kicker: COPY.cardTitle.movers,
        big: moved[0]!.label,
        line: moved[0]!.sentence,
      },
    });
  }

  if (length >= 30) {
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
      receipt("Sleep", "sleep", "", (d) => d.sleepMinutes, hoursMinutes),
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
          line: COPY.receiptsLine,
        },
      });
    }
  }

  const steps = nextSteps(days);
  cards.push({
    id: "steps",
    kind: "steps",
    title: COPY.cardTitle.steps,
    steps,
    share: { kicker: COPY.cardTitle.steps, big: steps[0] ?? "", line: COPY.notAdvice },
  });

  const summary = cards.flatMap((card) =>
    card.kind === "headline" || card.kind === "rhythm"
      ? [card.share.big]
      : card.kind === "activity"
        ? [COPY.stepsADay(card.hero)]
        : card.kind === "trail"
          ? [COPY.walked(card.share.big)]
          : [],
  );
  cards.push({
    id: "share",
    kind: "share",
    title: COPY.cardTitle.share,
    lines: summary,
    share: {
      kicker: `${COPY.title} · ${word}`,
      big: summary[0] ?? word,
      line: COPY.synthetic,
    },
  });

  return {
    period,
    periodWord: word,
    cards: cards.map((card): RecapCard => ({ ...card, stage: STAGE[card.kind] })),
  };
};
