import { type Category } from "@/infrastructure/charts/category-token";
import { type Measure, MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { deviceColour } from "./device-colours";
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
  // German joins words ("Nüchternglukose"), so glukose and blutzucker count anywhere.
  if (/\bglucose\b|glukose|blutzucker/i.test(label)) return "glucose";
  return undefined;
};

export type ReadingIdentity = Readonly<{
  id: string;
  measure?: Measure | null;
  codeSystem?: string | null;
  code?: string | null;
  label?: string;
}>;

/**
 * The colour category of a reading on Your Day, for a single day's chart and
 * a range's card alike, so both agree with the replay on the same page: heart
 * red, steps and workouts amber, sleep violet, glucose ochre, every other
 * reading teal (LDL too, as its particles on the body). A known measure
 * decides first, so an imported heart rate is red like the demo's; then the
 * connectors' table by code system and code, in any unit (device-colours.ts);
 * then the name, for exported files and lab rows; then the demo's chart ids.
 */
export const readingCategory = ({
  id,
  measure,
  codeSystem,
  code,
  label,
}: ReadingIdentity): Category => {
  const known =
    (measure ? BY_MEASURE.get(measure) : undefined) ??
    deviceColour(codeSystem, code, label) ??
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

/** A single day's chart: its measure, its first reading's coding, its name and id. */
export const yourDayCategory = (
  chart: Pick<YourDayChartDefinition, "id" | "label"> &
    Partial<Pick<YourDayChartDefinition, "measure" | "observations">>,
): Category =>
  readingCategory({
    id: chart.id,
    measure: chart.measure,
    codeSystem: chart.observations?.[0]?.codeSystem ?? null,
    code: chart.observations?.[0]?.code ?? null,
    label: chart.label,
  });
