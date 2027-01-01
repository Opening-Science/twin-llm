import { type Category } from "@/infrastructure/charts/category-token";
import { type Measure, MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { type YourDayChartDefinition } from "./your-day-charts";

/** A measure's category, so a person's own imported readings match the replay. */
const BY_MEASURE = new Map<Measure, Category>([
  [MEASURES.heartRate, "heart"],
  [MEASURES.restingHeartRate, "heart"],
  [MEASURES.lowestSleepHeartRate, "heart"],
  [MEASURES.workoutHeartRate, "heart"],
  [MEASURES.hrvSdnn, "hrv"],
  [MEASURES.hrvRmssd, "hrv"],
  [MEASURES.steps, "steps"],
  [MEASURES.stepsPerDay, "steps"],
  [MEASURES.workoutDuration, "activity"],
  [MEASURES.sleepDuration, "sleep"],
]);

/**
 * A known LOINC code's category whatever unit it comes in (8867-4 in "bpm",
 * steps in "steps", sleep in "h"): the measures' own codes, and glucose's in
 * mg/dL and mmol/L (blood, serum or plasma, fasting, capillary by meter and
 * by strip, a sensor).
 */
const BY_CODE = new Map<string, Category>([
  ...[...BY_MEASURE].flatMap(([measure, category]): [string, Category][] =>
    measure.code ? [[measure.code, category]] : [],
  ),
  ...[
    "2339-0",
    "2345-7",
    "2340-8",
    "1558-6",
    "41653-7",
    "15074-8",
    "14749-6",
    "14743-9",
    "99504-3",
  ].map((code): [string, Category] => [code, "glucose"]),
]);

/**
 * Last, by the reading's name: a connected device's averages have no measure
 * of their own on purpose ("WHOOP cycle average heart rate", "Average Heart
 * Rate During Sleep"), but must still be red beside the replay's heart. HRV
 * before heart rate; a breathing rate stays teal. Glucose in English or
 * German, never glucose-6-phosphate dehydrogenase.
 */
const byName = (label: string): Category | undefined => {
  if (/heart rate variability|\bhrv\b/i.test(label)) return "hrv";
  // Not "pulse": oxygen saturation is measured by pulse oximetry.
  if (/heart rate/i.test(label)) return "heart";
  if (/phosphate|dehydrogenase/i.test(label)) return undefined;
  if (/\b(glucose|glukose|blutzucker)\b/i.test(label)) return "glucose";
  return undefined;
};

export type ReadingIdentity = Readonly<{
  id: string;
  measure?: Measure | null;
  code?: string | null;
  label?: string;
}>;

/**
 * The colour category of a reading on Your Day, for a single day's chart and
 * a range's card alike, so both agree with the replay on the same page: heart
 * red, steps and workouts amber, sleep violet, glucose ochre, every other
 * reading teal (LDL too, as its particles on the body). A known measure
 * decides first, so an imported heart rate is red like the demo's; then a
 * known code in any unit; then the name; then the demo's own chart ids.
 */
export const readingCategory = ({
  id,
  measure,
  code,
  label,
}: ReadingIdentity): Category => {
  const known =
    (measure ? BY_MEASURE.get(measure) : undefined) ??
    (code ? BY_CODE.get(code) : undefined) ??
    byName(label ?? "");
  if (known) return known;
  switch (id) {
    case "heart_rate":
    case "resting_heart_rate":
      return "heart";
    case "hrv_rmssd":
      return "hrv";
    case "steps":
    case "activity":
      return "steps";
    case "sleep":
      return "sleep";
    case "glucose":
    case "blood_glucose":
      return "glucose";
    default:
      return "vitals";
  }
};

/** A single day's chart: its measure, its first reading's code, its name and id. */
export const yourDayCategory = (
  chart: Pick<YourDayChartDefinition, "id" | "label"> &
    Partial<Pick<YourDayChartDefinition, "measure" | "observations">>,
): Category =>
  readingCategory({
    id: chart.id,
    measure: chart.measure,
    code: chart.observations?.[0]?.code ?? null,
    label: chart.label,
  });
