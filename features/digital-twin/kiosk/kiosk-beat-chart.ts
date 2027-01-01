import { type Category, type StageSpan } from "@/infrastructure/charts/kit";
import { type DayReading } from "@/packages/query-tools/day-beats";
import { type KioskDay } from "@/packages/query-tools/kiosk-day";
import { type MockNight } from "@/packages/query-tools/mock-night";

import { KIOSK_WORKED_OUT } from "./kiosk-copy";

/**
 * Which kit chart a kiosk beat draws, from the day's beats, the readings
 * behind them and, for a beat in the night, the mock night beside it. Pure,
 * so it is tested apart from the screen:
 *
 * - a beat inside the night: the night's stages and its score;
 * - heart rate or glucose: every reading of that measure from the first of
 *   the day up to this beat, as bars, the latest one lit, so a rise to a
 *   peak reads as one; never a chart of a single point;
 * - a narrated beat (insulin), or fewer than two readings: no chart.
 */

type Beat = KioskDay["beats"][number];

export type KioskBeatChart =
  | Readonly<{
      kind: "sleep";
      spans: readonly StageSpan[];
      axis: readonly [string, string];
      score: number;
      band: string;
      parts: MockNight["score"]["parts"];
    }>
  | Readonly<{
      kind: "bars";
      values: readonly number[];
      unit: string;
      /** When the bars start: the first reading of the day. */
      from: string;
      /** The reading the beat's "up" or "down" is taken against, and the one at this beat. */
      before: Readonly<{ time: string; value: number }>;
      now: Readonly<{ time: string; value: number }>;
      /** Where the bars start, so a rise from 85 to 135 shows. */
      floor: number;
    }>
  | Readonly<{ kind: "none" }>;

/** Minutes after midnight for an "HH:MM" time. */
export const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Inside a night that may cross midnight: from bedtime up to (not at) waking. */
export const inNight = (time: string, night: MockNight): boolean => {
  const at = minutesOf(time);
  const from = minutesOf(night.bedtime);
  const to = minutesOf(night.wake);
  return from <= to ? at >= from && at < to : at >= from || at < to;
};

const FLOOR = { heart_rate: 40, glucose: 60 } as const;

const valueOf = (beat: Beat, reading: DayReading): number | null =>
  beat.measure === "heart_rate"
    ? reading.heartRatePerMin
    : beat.specimen === "sensor"
      ? (reading.sensorGlucoseMgDl ?? null)
      : reading.glucoseMgDl;

/** The readings of the beat's measure up to the beat; the beats' own values without readings. */
const soFar = (
  day: KioskDay,
  beat: Beat,
  readings: readonly DayReading[],
): readonly Readonly<{ time: string; value: number }>[] => {
  const now = minutesOf(beat.time);
  const points =
    readings.length > 0
      ? readings.map((reading) => ({ time: reading.time, value: valueOf(beat, reading) }))
      : day.beats
          .filter((one) => one.measure === beat.measure && one.specimen === beat.specimen)
          .map((one) => ({ time: one.time, value: one.value }));
  return points
    .filter((point) => minutesOf(point.time) <= now)
    .flatMap((point) =>
      point.value === null ? [] : [{ time: point.time, value: point.value }],
    )
    .filter(
      (point, index, all) => all.findIndex((one) => one.time === point.time) === index,
    );
};

export const kioskBeatChart = (
  day: KioskDay,
  index: number,
  night: MockNight | null,
  readings: readonly DayReading[] = [],
): KioskBeatChart => {
  const beat = day.beats[index];
  if (!beat) return { kind: "none" };
  if (night && inNight(beat.time, night)) {
    return {
      kind: "sleep",
      spans: night.spans,
      axis: [night.bedtime, night.wake],
      score: night.score.parts.reduce((sum, part) => sum + part.value, 0),
      band: night.score.band,
      parts: night.score.parts,
    };
  }
  if (beat.measure === "insulin" || beat.unit === null) return { kind: "none" };
  const points = soFar(day, beat, readings);
  const first = points[0];
  const before = points.at(-2);
  const now = points.at(-1);
  if (!first || !before || !now) return { kind: "none" };
  return {
    kind: "bars",
    values: points.map((point) => point.value),
    unit: beat.unit,
    from: first.time,
    before,
    now,
    floor: FLOOR[beat.measure],
  };
};

/** The kit colour for a beat: sleep, heart, glucose (as on Your Day), or the rest. */
export const beatCategory = (beat: Beat, chart: KioskBeatChart): Category =>
  chart.kind === "sleep"
    ? "sleep"
    : beat.measure === "heart_rate"
      ? "heart"
      : beat.measure === "glucose"
        ? "activity"
        : "vitals";

export type BeatTag = "measured" | "derived" | "narrated" | "synthetic";

/**
 * The value line split into the value and where it comes from, so the source
 * reads as the kit's tag: "Heart rate up · about 52 /min" and "illustrative,
 * not measured". The words are the day's own, except "derived", which the
 * kiosk says in plain words (`KIOSK_WORKED_OUT`).
 */
export const beatLine = (
  beat: Beat,
): Readonly<{ value: string; source: string; tag: BeatTag }> => {
  const at = beat.line.lastIndexOf(" · ");
  const value = at < 0 ? beat.line : beat.line.slice(0, at);
  const source = at < 0 ? beat.source : beat.line.slice(at + 3);
  const tag: BeatTag =
    beat.source === "measured" && source.startsWith("illustrative")
      ? "synthetic"
      : beat.source;
  return { value, source: tag === "derived" ? KIOSK_WORKED_OUT : source, tag };
};

/**
 * The body sentence as a visitor reads it: the contract's threshold note
 * "(placeholder, without diabetes)" is for the people who set the rule, not
 * for the room. A stretch past a threshold is said as one plain sentence. Only
 * the kiosk rewords it: the shared day keeps its own words.
 */
export const visitorSentence = (text: string): string =>
  text
    .replace(/\s*\(placeholder[^)]*\)/g, "")
    .replace("past the threshold", "above the limit")
    .replace(
      /(above the limit for a while)\. (?:Blood|Sensor) glucose above /,
      "$1: over ",
    );
