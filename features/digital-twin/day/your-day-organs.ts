import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import { markerAnatomy, REGION_ANATOMY } from "@/packages/biomarkers/region-anatomy";
import { VITAL_ANATOMY, type VitalId } from "@/packages/biomarkers/vitals";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";

import {
  dayPointCount,
  SLEEP_CHART_ID,
  type YourDayChartData,
  type YourDayChartDefinition,
} from "./charts/your-day-charts";

const vitalByMeasure = new Map<YourDayChartDefinition["measure"], VitalId>([
  [MEASURES.heartRate, "heartRate"],
  [MEASURES.lowestSleepHeartRate, "heartRate"],
  [MEASURES.workoutHeartRate, "heartRate"],
  [MEASURES.restingHeartRate, "rhr"],
  [MEASURES.hrvRmssd, "hrv"],
  [MEASURES.hrvSdnn, "hrv"],
  [MEASURES.oxygenSaturation, "spo2"],
  [MEASURES.respiratoryRate, "respiration"],
  [MEASURES.sleepDuration, "sleep"],
]);
const markers = listBiomarkers();
const noGroups: readonly string[] = [];
const boneGroups = new Set(REGION_ANATOMY.bone.target?.hraGroups);

export const isBoneGroup = (group: string) => boneGroups.has(group);

/** What decides a chart's organs; a range's measures pass the same fields. */
export type OrganChartIdentity = Pick<
  YourDayChartDefinition,
  "id" | "selector" | "measure" | "marker" | "observations"
>;

export function organsForChart(chart: OrganChartIdentity): readonly string[] {
  // Replay glucose has an existing illustrative pancreas association, separate from Anchor labs.
  if (chart.selector?.stream === "glucose") return ["pancreas"];
  const vital = chart.id === SLEEP_CHART_ID ? "sleep" : vitalByMeasure.get(chart.measure);
  if (vital) {
    const { hraGroups, secondaryHraGroups } = VITAL_ANATOMY[vital];
    return [...new Set([...hraGroups, ...secondaryHraGroups])];
  }
  const row = chart.observations?.[0];
  const matches =
    row?.codeSystem === LOINC_SYSTEM && row.code
      ? markers.filter(({ loincCode }) => loincCode === row.code)
      : [];
  const marker = chart.marker ?? (matches.length === 1 ? matches[0] : undefined);
  return marker
    ? [...new Set(markerAnatomy(marker).targets.flatMap(({ hraGroups }) => hraGroups))]
    : noGroups;
}

export const organForChart = (
  chart: YourDayChartDefinition,
  available?: ReadonlySet<string>,
) => organsForChart(chart).find((group) => available?.has(group) ?? true);

export function chartsForOrgan(
  organ: string,
  charts: readonly YourDayChartDefinition[],
  data: YourDayChartData | null,
) {
  return charts.filter(
    (chart) => organsForChart(chart).includes(organ) && dayPointCount(chart, data) > 0,
  );
}
