import { tool } from "ai";

import type { WearableSummaries } from "@/infrastructure/offered-keys";

import {
  baselineDeviationInput,
  compareWindowsInput,
  coverageInput,
  latestByLoincInput,
  listSubjectsInput,
  observationsForSubjectInput,
  subjectWindowInput,
  summaryStatsInput,
  TOOL_DEFINITIONS,
  trendInput,
  rangePositionInput,
  convertUnitInput,
  cohortPositionInput,
  conditionsTimelineInput,
  medicationsTimelineInput,
  sleepSummaryInput,
  hrvTrendInput,
  restingHrTrendInput,
  trainingLoadInput,
  crossSourceCompareInput,
  valuesAroundEventInput,
  rhythmIrregularityInput,
  cohortEventRatesInput,
  showMyDayInput,
  showMyPeriodInput,
} from "./schemas";
import {
  IMPORTED_CONDITIONS_TOOL,
  IMPORTED_DATASETS_TOOL,
  IMPORTED_LATEST_TOOL,
  IMPORTED_MEDICATIONS_TOOL,
  IMPORTED_TABLE_TOOL,
  IMPORTED_TREND_TOOL,
  type ImportedToolName,
} from "./imported-names";
import {
  IMPORTED_TOOL_DEFINITIONS,
  importedConditionsInput,
  importedDatasetsInput,
  importedLatestInput,
  importedMedicationsInput,
  importedTableInput,
  importedTrendInput,
} from "./imported-schemas";
import {
  type ImportedToolDeps,
  runImportedConditions,
  runImportedDatasets,
  runImportedLatest,
  runImportedMedications,
  runImportedTable,
  runImportedTrend,
} from "./imported-tools";
import { modelInputSchema } from "./model-schema";
import type { QueryToolPorts } from "./ports";
import type { SessionScope } from "./scope";
import {
  runBaselineDeviation,
  runCompareWindows,
  runCoverage,
  runLatestByLoinc,
  runListSubjects,
  runObservationsForSubject,
  runSubjectWindow,
  runSummaryStats,
  runTrend,
  runRangePosition,
  runConvertUnit,
  runCohortPosition,
  runConditionsTimeline,
  runMedicationsTimeline,
  runSleepSummary,
  runHrvTrend,
  runRestingHrTrend,
  runTrainingLoad,
  runCrossSourceCompare,
  runValuesAroundEvent,
  runRhythmIrregularity,
  runCohortEventRates,
  runShowMyDay,
  runShowMyPeriod,
} from "./tools";
import { NO_WEARABLE_SNAPSHOTS } from "./wearable-readings";

const description = (name: (typeof TOOL_DEFINITIONS)[number]["name"]): string =>
  TOOL_DEFINITIONS.find((definition) => definition.name === name)?.description ?? name;

/**
 * `ports` reaches the analytics tools only (trend, baseline_deviation, coverage,
 * compare_windows, the wearable tools); the B1 reads still use the database
 * directly. Left out, every tool uses its default ports, as before.
 *
 * `wearables` is the snapshots the turn already loaded (none in synthetic
 * mode); only the four wearable tools read them.
 */
export const createQueryTools = (
  scope: SessionScope,
  ports?: QueryToolPorts,
  wearables: WearableSummaries = NO_WEARABLE_SNAPSHOTS,
) => ({
  // Synthetic mode only: `list_subjects` takes a cohort_id and is always
  // refused in personal mode, so leaving it out keeps personal turns from
  // offering cohort lookups and stays within the prompt budget (#1334).
  ...(scope.mode === "synthetic"
    ? {
        list_subjects: tool({
          description: description("list_subjects"),
          inputSchema: modelInputSchema(listSubjectsInput),
          execute: async (input) => runListSubjects(scope, input),
        }),
      }
    : {}),
  subject_window: tool({
    description: description("subject_window"),
    inputSchema: modelInputSchema(subjectWindowInput),
    execute: async (input) => runSubjectWindow(scope, input),
  }),
  observations_for_subject: tool({
    description: description("observations_for_subject"),
    inputSchema: modelInputSchema(observationsForSubjectInput),
    execute: async (input) => runObservationsForSubject(scope, input),
  }),
  latest_by_loinc: tool({
    description: description("latest_by_loinc"),
    inputSchema: modelInputSchema(latestByLoincInput),
    execute: async (input) => runLatestByLoinc(scope, input),
  }),
  summary_stats: tool({
    description: description("summary_stats"),
    inputSchema: modelInputSchema(summaryStatsInput),
    execute: async (input) => runSummaryStats(scope, input),
  }),
  trend: tool({
    description: description("trend"),
    inputSchema: modelInputSchema(trendInput),
    execute: async (input) => runTrend(scope, input, ports),
  }),
  baseline_deviation: tool({
    description: description("baseline_deviation"),
    inputSchema: modelInputSchema(baselineDeviationInput),
    execute: async (input) => runBaselineDeviation(scope, input, ports),
  }),
  coverage: tool({
    description: description("coverage"),
    inputSchema: modelInputSchema(coverageInput),
    execute: async (input) => runCoverage(scope, input, ports),
  }),
  compare_windows: tool({
    description: description("compare_windows"),
    inputSchema: modelInputSchema(compareWindowsInput),
    execute: async (input) => runCompareWindows(scope, input, ports),
  }),
  range_position: tool({
    description: description("range_position"),
    inputSchema: modelInputSchema(rangePositionInput),
    execute: async (input) => runRangePosition(scope, input, ports),
  }),
  convert_unit: tool({
    description: description("convert_unit"),
    inputSchema: modelInputSchema(convertUnitInput),
    execute: async (input) => runConvertUnit(scope, input, ports),
  }),
  cohort_position: tool({
    description: description("cohort_position"),
    inputSchema: modelInputSchema(cohortPositionInput),
    execute: async (input) => runCohortPosition(scope, input, ports),
  }),
  conditions_timeline: tool({
    description: description("conditions_timeline"),
    inputSchema: modelInputSchema(conditionsTimelineInput),
    execute: async (input) => runConditionsTimeline(scope, input, ports),
  }),
  medications_timeline: tool({
    description: description("medications_timeline"),
    inputSchema: modelInputSchema(medicationsTimelineInput),
    execute: async (input) => runMedicationsTimeline(scope, input, ports),
  }),
  sleep_summary: tool({
    description: description("sleep_summary"),
    inputSchema: modelInputSchema(sleepSummaryInput),
    execute: async (input) => runSleepSummary(scope, input, ports, wearables),
  }),
  hrv_trend: tool({
    description: description("hrv_trend"),
    inputSchema: modelInputSchema(hrvTrendInput),
    execute: async (input) => runHrvTrend(scope, input, ports, wearables),
  }),
  resting_hr_trend: tool({
    description: description("resting_hr_trend"),
    inputSchema: modelInputSchema(restingHrTrendInput),
    execute: async (input) => runRestingHrTrend(scope, input, ports, wearables),
  }),
  training_load: tool({
    description: description("training_load"),
    inputSchema: modelInputSchema(trainingLoadInput),
    execute: async (input) => runTrainingLoad(scope, input, ports, wearables),
  }),
  cross_source_compare: tool({
    description: description("cross_source_compare"),
    inputSchema: modelInputSchema(crossSourceCompareInput),
    execute: async (input) => runCrossSourceCompare(scope, input, ports, wearables),
  }),
  values_around_event: tool({
    description: description("values_around_event"),
    inputSchema: modelInputSchema(valuesAroundEventInput),
    execute: async (input) => runValuesAroundEvent(scope, input, ports),
  }),
  rhythm_irregularity: tool({
    description: description("rhythm_irregularity"),
    inputSchema: modelInputSchema(rhythmIrregularityInput),
    execute: async (input) => runRhythmIrregularity(scope, input, ports),
  }),
  // Synthetic mode only: a personal turn would always be refused, so they are not
  // offered there and their schemas stay out of the personal prompt budget (#293).
  ...(scope.mode === "synthetic"
    ? {
        cohort_event_rates: tool({
          description: description("cohort_event_rates"),
          inputSchema: modelInputSchema(cohortEventRatesInput),
          execute: async (input) => runCohortEventRates(scope, input, ports),
        }),
        show_my_day: tool({
          description: description("show_my_day"),
          inputSchema: modelInputSchema(showMyDayInput),
          execute: async (input) => runShowMyDay(scope, input, ports),
        }),
        show_my_period: tool({
          description: description("show_my_period"),
          inputSchema: modelInputSchema(showMyPeriodInput),
          execute: async (input) => runShowMyPeriod(scope, input, ports),
        }),
      }
    : {}),
});

const importedDescription = (name: ImportedToolName): string =>
  IMPORTED_TOOL_DEFINITIONS.find((definition) => definition.name === name)?.description ??
  name;

/**
 * The imported-data tools (#181). Only the chat route passes `deps`, and only
 * when the imported-data policy allowed this turn (personal mode, Ollama on
 * loopback); each call asks the policy again.
 */
export const createImportedTools = (deps: ImportedToolDeps) => ({
  [IMPORTED_DATASETS_TOOL]: tool({
    description: importedDescription(IMPORTED_DATASETS_TOOL),
    inputSchema: modelInputSchema(importedDatasetsInput),
    execute: async (input) => runImportedDatasets(deps, input),
  }),
  [IMPORTED_LATEST_TOOL]: tool({
    description: importedDescription(IMPORTED_LATEST_TOOL),
    inputSchema: modelInputSchema(importedLatestInput),
    execute: async (input) => runImportedLatest(deps, input),
  }),
  [IMPORTED_TREND_TOOL]: tool({
    description: importedDescription(IMPORTED_TREND_TOOL),
    inputSchema: modelInputSchema(importedTrendInput),
    execute: async (input) => runImportedTrend(deps, input),
  }),
  [IMPORTED_TABLE_TOOL]: tool({
    description: importedDescription(IMPORTED_TABLE_TOOL),
    inputSchema: modelInputSchema(importedTableInput),
    execute: async (input) => runImportedTable(deps, input),
  }),
  [IMPORTED_CONDITIONS_TOOL]: tool({
    description: importedDescription(IMPORTED_CONDITIONS_TOOL),
    inputSchema: modelInputSchema(importedConditionsInput),
    execute: async (input) => runImportedConditions(deps, input),
  }),
  [IMPORTED_MEDICATIONS_TOOL]: tool({
    description: importedDescription(IMPORTED_MEDICATIONS_TOOL),
    inputSchema: modelInputSchema(importedMedicationsInput),
    execute: async (input) => runImportedMedications(deps, input),
  }),
});
