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
 * Glucose's LOINC codes, in mg/dL and in mmol/L: blood, serum or plasma,
 * capillary by meter and by test strip.
 */
const GLUCOSE_LOINC = new Set([
  "2339-0",
  "2345-7",
  "2340-8",
  "41653-7",
  "15074-8",
  "14749-6",
  "14743-9",
]);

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
 * decides first, so an imported heart rate is red like the demo's; then
 * glucose by its code or name, in either unit; then the demo's own chart ids.
 */
export const readingCategory = ({
  id,
  measure,
  code,
  label,
}: ReadingIdentity): Category => {
  const byMeasure = measure ? BY_MEASURE.get(measure) : undefined;
  if (byMeasure) return byMeasure;
  if ((code && GLUCOSE_LOINC.has(code)) || /\bglucose\b/i.test(label ?? ""))
    return "glucose";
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
