import { groupLabel } from "@/packages/anatomy/highlight";
import {
  ORGAN_GROUPS,
  TWIN_FOCUS_ORGANS,
  twinFocus,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";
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

const focusOrganOf = (group: string): TwinFocusOrgan | undefined =>
  TWIN_FOCUS_ORGANS.find((organ) => ORGAN_GROUPS[organ].includes(group));

/**
 * The organ a picked HRA group stands for. A twin focus organ is one organ
 * whichever of its groups was hit, named as the rest of the app names it. The
 * brain needs this: HRA's whole brain is `allenbrain` (the Allen brain atlas
 * inside HRA), and its `brain` group is the optic chiasm alone; both read
 * "Brain" and select the whole brain. Other groups keep their own key and
 * label (`fallbackLabel`, else one made from the key).
 */
export function yourDayOrgan(
  group: string,
  fallbackLabel?: string,
): Readonly<{ id: string; label: string }> {
  const focus = focusOrganOf(group);
  if (focus) return { id: ORGAN_GROUPS[focus][0]!, label: twinFocus(focus).label };
  return { id: group, label: fallbackLabel ?? groupLabel(group) };
}

/** Every HRA group a selected organ lights, frames and lists charts for. */
export const organGroups = (id: string): readonly string[] => {
  const focus = focusOrganOf(id);
  return focus ? ORGAN_GROUPS[focus] : [id];
};

/** Whether a chart or measure mapped to `organs` belongs to the selected organ. */
export const mapsToOrgan = (organs: readonly string[] | undefined, id: string) =>
  organs?.some((group) => organGroups(id).includes(group)) ?? false;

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
    (chart) =>
      mapsToOrgan(organsForChart(chart), organ) && dayPointCount(chart, data) > 0,
  );
}
