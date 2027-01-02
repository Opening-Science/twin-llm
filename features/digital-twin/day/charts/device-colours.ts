import { type Category } from "@/infrastructure/charts/category-token";

const LOINC = "http://loinc.org";
const OURA = "http://opentwin.ch/fhir/CodeSystem/oura";
const WHOOP = "http://opentwin.ch/fhir/CodeSystem/whoop";
const GOOGLE = "http://opentwin.ch/fhir/CodeSystem/google-health";
const VITRONIC = "http://opentwin.ch/fhir/CodeSystem/vitronic";

/** Codes that each take one category, written once per category below. */
const each = (category: Category, codes: readonly string[]) =>
  codes.map((code): [string, Category] => [code, category]);

/** One system's codes; a code written twice is a mistake, so it throws. */
const table = (...entries: [string, Category][]): ReadonlyMap<string, Category> => {
  const map = new Map<string, Category>();
  for (const [code, category] of entries) {
    if (map.has(code)) throw new Error(`Colour table lists ${code} twice`);
    map.set(code, category);
  }
  return map;
};

/**
 * The colour of every reading a connector writes, by code system and code,
 * for the colour only: it never makes one reading another measure (that is
 * `ALIASES` in vendor-measures.ts, kept apart on purpose). A part of a record
 * takes its record's area: the stages and minutes of a night are sleep, the
 * minutes, calories and distances of a day's movement are activity. Scores go
 * where brand.md says: a sleep score is sleep, an activity score or strain is
 * activity, readiness and its contributors are readiness, recovery, stress
 * and resilience are recovery, all chart-1's teal but sleep and activity.
 * Teal is a choice here, never a gap: breathing, oxygen, temperature, body
 * size, fitness (VO2max) and food are vitals. `device-colours.test.ts`
 * fails when a connector writes a code this table leaves out.
 */
export const DEVICE_COLOURS: Readonly<Record<string, ReadonlyMap<string, Category>>> = {
  [LOINC]: table(
    ...each("heart", ["8867-4", "40443-4", "103222-6"]),
    ...each("hrv", ["80404-7"]),
    ...each("steps", ["55423-8", "41950-7"]),
    ...each("activity", ["41979-6", "41981-2"]),
    ...each("sleep", [
      "93832-4",
      "93829-0",
      "93831-6",
      "93830-8",
      "103212-7",
      "103213-5",
    ]),
    ...each("glucose", [
      "2339-0",
      "2345-7",
      "2340-8",
      "1558-6",
      "41653-7",
      "15074-8",
      "14749-6",
      "14743-9",
      "99504-3",
    ]),
    ...each("vitals", [
      "9279-1",
      "59408-5",
      "8310-5",
      "29463-7",
      "8302-2",
      "39156-5",
      "41982-0",
      "94122-9",
      "77196-4",
    ]),
  ),
  [OURA]: table(
    ...each("sleep", [
      "sleep-score",
      "sleep-score-delta",
      "awake-time",
      "sleep-efficiency-percentage",
      "restless-periods",
    ]),
    ...each("heart", ["sleep-average-heart-rate", "session-mean-heart-rate"]),
    ...each("hrv", ["sleep-average-hrv", "session-mean-heart-rate-variability"]),
    ...each("activity", [
      "activity-score",
      "active-calories",
      "target-calories",
      "meet-daily-targets",
      "move-every-hour",
      "recovery-time",
      "stay-active",
      "training-frequency",
      "training-volume",
      "average-met",
      "high-activity-met-minutes",
      "medium-activity-met-minutes",
      "low-activity-met-minutes",
      "sedentary-met-minutes",
      "high-activity-time",
      "medium-activity-time",
      "low-activity-time",
      "sedentary-time",
      "resting-time",
      "non-wear-time",
      "equivalent-walking-distance",
      "meters-to-target",
      "target-meters",
      "inactivity-alerts",
      "workout-distance",
    ]),
    // Readiness's contributors are scores, not the readings they are named after.
    ...each("readiness", [
      "readiness-score",
      "readiness-score-delta",
      "activity-balance",
      "hrv-balance",
      "previous-day-activity",
      "previous-night",
      "recovery-index",
      "resting-heart-rate",
      "sleep-balance",
      "sleep-regularity",
    ]),
    ...each("recovery", [
      "sleep-recovery",
      "daytime-recovery",
      "stress",
      "stress-high",
      "recovery-high",
    ]),
    ...each("vitals", [
      "sleep-average-breath",
      "temperature-deviation",
      "temperature-trend-deviation",
      "spo2-daily-average",
      "breathing-disturbance-index",
      "session-mean-motion-count",
      "vascular-age",
      "ring-size",
    ]),
  ),
  [WHOOP]: table(
    ...each("heart", [
      "recovery-resting-heart-rate",
      "cycle-average-heart-rate",
      "workout-average-heart-rate",
      "workout-max-heart-rate",
    ]),
    ...each("hrv", ["hrv-rmssd"]),
    // A workout's strain, distance and minutes in each heart-rate zone, from
    // this repo's own mapper (whoop-workout.ts), are activity like Google's.
    ...each("activity", [
      "day-strain",
      "workout-strain",
      "workout-distance",
      ...[0, 1, 2, 3, 4, 5].map((zone) => `workout-hr-zone-${zone}`),
    ]),
    ...each("sleep", ["sleep-performance", "sleep-efficiency"]),
    ...each("recovery", ["recovery-score"]),
    ...each("vitals", ["spo2-percentage"]),
  ),
  [GOOGLE]: table(
    ...each("heart", [
      "non-rem-heart-rate",
      "average-heart-rate",
      "alert-window-count",
      ...[
        "heart_rate_zone_type_unspecified",
        "light",
        "moderate",
        "vigorous",
        "peak",
        "unknown",
      ].flatMap((zone) => [`heart-rate-zone-${zone}-min`, `heart-rate-zone-${zone}-max`]),
    ]),
    ...each("hrv", [
      "average-heart-rate-variability",
      "deep-sleep-rmssd",
      "entropy",
      "heart-rate-variability",
      "standard-deviation",
    ]),
    ...each("activity", [
      "active-energy-burned",
      "active-minutes-activity_level_unspecified",
      "active-minutes-light",
      "active-minutes-moderate",
      "active-minutes-vigorous",
      "active-minutes-unknown",
      "active-zone-minutes",
      "time-in-heart-rate-zone",
      "duration",
      "altitude",
      "distance",
      "floors",
      "elevation-gain",
      "sedentary-period",
      "swim-lengths-data",
    ]),
    ...each("sleep", [
      "minutes-awake",
      "minutes-after-wake-up",
      "stage-minutes-sleep_stage_type_unspecified",
      "stage-minutes-awake",
      "stage-minutes-light",
      "stage-minutes-deep",
      "stage-minutes-rem",
      "stage-minutes-asleep",
      "stage-minutes-restless",
      "out-of-bed-segment-count",
      "out-of-bed-segment",
    ]),
    ...each("vitals", [
      "daily-oxygen-saturation",
      "oxygen-saturation",
      "lower-bound-percentage",
      "upper-bound-percentage",
      "standard-deviation-percentage",
      "daily-respiratory-rate",
      "respiratory-rate-sleep-summary",
      "deep-sleep-breaths-per-minute",
      "light-sleep-breaths-per-minute",
      "rem-sleep-breaths-per-minute",
      "nightly-temperature",
      "baseline-temperature",
      "relative-nightly-stddev-30d",
      "daily-vo2-max",
      "vo2-max",
      "run-vo2-max",
      "vo2-max-covariance",
      "basal-energy-burned",
      "hydration-log",
      "energy",
      "energy-from-fat",
      "total-carbohydrate",
      "total-fat",
      "sampling-frequency-hertz",
      "lead-number",
    ]),
  ),
};

/** Every BodyLoop scan reading is a body measurement: vitals, whatever its code. */
const WHOLE_SYSTEM: Readonly<Record<string, Category>> = { [VITRONIC]: "vitals" };

/**
 * The one code a connector writes with two meanings: Google Health's
 * "duration" is "Duration at this activity level" in an activity level and
 * "Stage duration" in a sleep stage (provider-google-health's interval.ts and
 * session.ts). The code cannot tell them apart, so the label does; the table
 * keeps activity for it, and a sleep stage's label makes it sleep.
 */
const byLabel = (system: string, code: string, label: string): Category | undefined =>
  system === GOOGLE && code === "duration" && /\bstage\b/i.test(label)
    ? "sleep"
    : undefined;

/**
 * A reading's colour from its coding, or undefined when the table does not
 * know it. A code with no system is read as LOINC, as exported files write it.
 */
export const deviceColour = (
  codeSystem: string | null | undefined,
  code: string | null | undefined,
  label = "",
): Category | undefined => {
  if (!code) return undefined;
  const system = codeSystem ?? LOINC;
  return (
    byLabel(system, code, label) ??
    DEVICE_COLOURS[system]?.get(code) ??
    WHOLE_SYSTEM[system]
  );
};
