// The pinned provider-whoop maps each sleep to observations dated at its start
// only, so the end, and with it the bedtime and wake time, is lost. Until
// upstream keeps it, each main sleep's period is added here from the payload
// provider-whoop fetched, the way workouts are (whoop-workout.ts). Only the
// public fhir-core barrel is used. No server-only so tests can map a fixture.
import {
  buildBundle,
  CATEGORY,
  createObservation,
  dataAbsentReason,
  deterministicId,
  SYSTEMS,
} from "@open-twin/fhir-core";
import type { Bundle, FhirResource, Observation, Reference } from "fhir/r4";

/** Same tag the upstream mappers write, so every Whoop resource reads as one connector. */
const CONNECTOR = { connector: "whoop", version: "0.1.0" } as const;

export const WHOOP_SLEEP_PERIOD_CODE = "sleep-period";

/** The fields of a provider-whoop sleep record read here; it sends nothing itself. */
type WhoopSleep = Readonly<{
  id?: string;
  start?: string;
  end?: string;
  nap?: boolean;
}>;
type MapperContext = Readonly<{ subject: Reference; subjectKey: string }>;

/**
 * One Observation per main sleep, carrying only when it began and ended
 * (`effectivePeriod`), so the root says `not-applicable` for a value. Naps are
 * left out, as upstream leaves them out of sleep, and a sleep without both
 * times, or ending before it began, is skipped rather than guessed at.
 */
export const mapWhoopSleepPeriodsToFHIR = (
  rows: readonly WhoopSleep[],
  context: MapperContext,
): Observation[] =>
  rows.flatMap((sleep) => {
    const { start, end } = sleep;
    if (sleep.nap || !start || !end || !(Date.parse(end) > Date.parse(start))) return [];
    const recordId = sleep.id ?? start;
    return [
      createObservation({
        id: deterministicId({
          connector: CONNECTOR.connector,
          subjectKey: context.subjectKey,
          recordId,
          measure: WHOOP_SLEEP_PERIOD_CODE,
        }),
        identifier: [{ system: SYSTEMS.WHOOP_IDENTIFIER, value: `${recordId}-period` }],
        code: {
          system: SYSTEMS.WHOOP,
          code: WHOOP_SLEEP_PERIOD_CODE,
          display: "WHOOP sleep period",
        },
        category: CATEGORY.ACTIVITY,
        subject: context.subject,
        effectivePeriod: { start, end },
        dataAbsentReason: dataAbsentReason("not-applicable"),
      }),
    ];
  });

/**
 * Adds the sleep periods to a Whoop bundle, under the subject it was built
 * with. With no main sleep the bundle is returned as is. The Patient the
 * subject points at is added by the caller (`withPersonPatient`).
 */
export const withWhoopSleepPeriods = (
  base: Bundle,
  sleep: readonly WhoopSleep[],
  options: {
    readonly subject: Reference;
    readonly subjectKey: string;
    readonly timestamp: string;
  },
): Bundle => {
  const mapped = mapWhoopSleepPeriodsToFHIR(sleep, options);
  if (mapped.length === 0) return base;
  const existing = (base.entry ?? [])
    .map((entry) => entry.resource)
    .filter((resource): resource is FhirResource => resource !== undefined);
  return buildBundle({
    connector: CONNECTOR,
    resources: [...existing, ...mapped],
    timestamp: options.timestamp,
    bundleKey: [CONNECTOR.connector, options.subjectKey, "sleep-period"].join("|"),
  });
};
