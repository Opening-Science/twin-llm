import { type Category, type Range, type StageSpan } from "@/infrastructure/charts/kit";
import { type KioskDay } from "@/packages/query-tools/kiosk-day";
import { type MockNight } from "@/packages/query-tools/mock-night";

/**
 * Which kit chart a kiosk beat draws, from the day's own beats (and, for a
 * beat in the night, the mock night beside it). Pure, so it is tested apart
 * from the screen:
 *
 * - a beat inside the night: the night's stages and its score;
 * - heart rate or glucose with a value: the day so far as range bars, one bar
 *   per three hours, built from that measure's beats up to this one;
 * - a narrated beat (insulin): no chart, the sentence alone.
 */

type Beat = KioskDay["beats"][number];

export const BUCKET_HOURS = 3;
const BUCKETS = 24 / BUCKET_HOURS;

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
      kind: "range";
      buckets: readonly (Range | null)[];
      unit: string;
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

const rangesSoFar = (day: KioskDay, beat: Beat): readonly (Range | null)[] => {
  const now = minutesOf(beat.time);
  const values = day.beats.filter(
    (one) =>
      one.measure === beat.measure &&
      one.specimen === beat.specimen &&
      one.value !== null &&
      minutesOf(one.time) <= now,
  );
  return Array.from({ length: BUCKETS }, (_, index) => {
    const from = index * BUCKET_HOURS * 60;
    const inside = values
      .filter((one) => {
        const at = minutesOf(one.time);
        return at >= from && at < from + BUCKET_HOURS * 60;
      })
      .map((one) => one.value as number);
    return inside.length === 0
      ? null
      : { min: Math.min(...inside), max: Math.max(...inside) };
  });
};

export const kioskBeatChart = (
  day: KioskDay,
  index: number,
  night: MockNight | null,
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
  if (beat.value === null || beat.unit === null) return { kind: "none" };
  return { kind: "range", buckets: rangesSoFar(day, beat), unit: beat.unit };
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
 * not measured". The words are the day's own; only the last part moves.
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
  return { value, source, tag };
};
