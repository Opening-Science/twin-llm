import { type Biomarker } from "@/packages/biomarkers/anchor-layer";
import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import { type AvailableReading } from "@/packages/query-tools/replay/items";

import { chartOrganCues, organEffectPlan } from "./organ-effects";
import { isSharedVendorCode } from "./vendor-measures";
import { chartPresentation, unitIdentity } from "./your-day-chart-units";
import { observationParticleSource } from "./your-day-particle-sources";
import {
  anchorMarkerFor,
  MEASURE_SYSTEMS,
  measureKeyFor,
  type YourDayChartDefinition,
} from "./your-day-charts";

export type DayObservation = Readonly<{
  id: string;
  sourceId: string;
  source: string;
  provenance: AvailableReading["provenance"] | "imported";
  codeSystem: string | null;
  code: string | null;
  label: string;
  unit: string;
  day: string;
  at: string;
  value: number;
  timing: "observation" | "day" | "interval";
  interval_min: number;
  /** The sleep a figure belongs to, a night or a nap, and when it began; `at` is its end. */
  sleep?: Readonly<{ night: boolean; start: string }>;
}>;

/** One identity for what a reading measures, within whatever `owner` keeps apart. */
const identityOf = (owner: string, row: DayObservation): string =>
  JSON.stringify([
    owner,
    row.code === null
      ? row.label
      : isSharedVendorCode(row.codeSystem, row.code)
        ? [row.codeSystem, row.code, row.label]
        : [row.codeSystem, row.code],
    unitIdentity(row.unit),
    row.timing,
  ]);

/**
 * What a reading measures, apart from the read it came in: `sourceId`
 * numbers imports per read, so a range and a day name the same import apart.
 */
export const observationMeasure = (row: DayObservation): string =>
  identityOf(row.source, row);

/** The series a reading belongs to within one read; two imports stay apart. */
export const observationSeries = (row: DayObservation): string =>
  identityOf(row.sourceId, row);

export function observationCharts(
  rows: readonly DayObservation[],
  markers: readonly Biomarker[] = listBiomarkers(),
): YourDayChartDefinition[] {
  const groups = new Map<string, DayObservation[]>();
  for (const row of rows) {
    const id = observationSeries(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return [...groups].flatMap(([key, observations]) => {
    const first = observations[0];
    if (!first) return [];
    const marker = anchorMarkerFor(markers, first);
    const measureKey = measureKeyFor(first);
    const chart: YourDayChartDefinition = {
      id: `observations:${key}`,
      selector: null,
      label: first.label,
      view: chartPresentation(first.unit, first.label, first.timing, first.code),
      system:
        marker?.systemId ?? (measureKey && MEASURE_SYSTEMS[measureKey]) ?? "unassigned",
      sources: [first.source],
      measure: measureKey ? MEASURES[measureKey] : null,
      marker,
      particleSource: observationParticleSource(first),
      observations: observations.sort((a, b) => a.at.localeCompare(b.at)),
    };
    // Any chart whose mapping reaches an organ gets the effects; none is listed by hand.
    return [
      organEffectPlan(chart)
        ? { ...chart, organCues: (data, context) => chartOrganCues(chart, data, context) }
        : chart,
    ];
  });
}
