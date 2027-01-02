import { SYSTEMS } from "@open-twin/fhir-core";
import { type Bundle, type Observation } from "fhir/r4";

import { isNightSleep, NEVER_A_NIGHT } from "@/infrastructure/night-sleep";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import {
  LOINC_SYSTEM,
  type ImportedObservationRecord,
} from "@/packages/query-tools/imported-ports";
import {
  inLocalDay,
  localClock,
  localDayBounds,
} from "@/packages/query-tools/replay/local-time";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import {
  isDailyRecord,
  isOuraScore,
  isSleepRecord,
  VENDOR_SYSTEMS,
} from "../charts/vendor-measures";
import { type DayObservation } from "../charts/your-day-observations";
import { type SleepReading } from "./main-sleep";
import { BLOOD_GLUCOSE_LOINC, SENSOR_GLUCOSE_LOINC } from "../glucose-codes";

export type ImportedDayObservation = ImportedObservationRecord &
  Readonly<{ codeSystem: string | null }>;

type Coding = Readonly<{ system?: string; code?: string; display?: string }>;

const identityCoding = (codings: readonly Coding[] = []) =>
  codings.find(({ system }) => system && VENDOR_SYSTEMS.has(system)) ??
  codings.find(({ system }) => system === LOINC_SYSTEM) ??
  codings[0];

const isSensorGlucose = (observation: Observation, coding: Coding | undefined) =>
  coding?.system === LOINC_SYSTEM &&
  coding.code === BLOOD_GLUCOSE_LOINC &&
  observation.component?.some(
    ({ code, valueString }) =>
      valueString === "INTERSTITIAL_FLUID" &&
      code.coding?.some(
        ({ system, code }) => system === SYSTEMS.GOOGLE_HEALTH && code === "specimen",
      ),
  ) === true;

/**
 * The local day an imported row belongs to: a dated row's own date, an
 * instant's calendar day in the zone. Coarser rows belong to no day.
 */
export function importedRowDay(row: ImportedDayObservation, zone: string): string | null {
  if (row.effectivePrecision === "day") return row.effectiveAt.toISOString().slice(0, 10);
  if (row.effectivePrecision === "instant") return localClock(row.effectiveAt, zone).day;
  return null;
}

/** One imported row as a reading of `day`; `index` and `sourceId` are scoped to the response. */
export function importedObservation(
  row: ImportedDayObservation,
  index: number,
  day: string,
  sourceId: string,
): DayObservation {
  const daily = row.effectivePrecision === "day";
  return {
    id: `import-row:${index}`,
    codeSystem: row.codeSystem,
    code: row.code,
    unit: row.unit,
    value: row.value,
    day,
    at: row.effectiveAt.toISOString(),
    sourceId,
    source: YOUR_DAY_COPY.personal.importedSource,
    provenance: "imported",
    label: row.display,
    timing: daily ? "day" : "observation",
    interval_min: 0,
  };
}

export function importedDayObservations(
  rows: readonly ImportedDayObservation[],
  day: string,
  zone: string,
): DayObservation[] {
  const bounds = localDayBounds(day, zone);
  // The browser gets opaque keys scoped to this response, never database ids:
  // `id` is the row's position in this read, and `sourceId` numbers each
  // dataset in the order it first appears, which keeps two imports apart.
  const datasetKey = new Map(
    [...new Set(rows.map(({ datasetId }) => datasetId))].map((id, index) => [
      id,
      `import-set:${index}`,
    ]),
  );
  return rows.flatMap((row, index) => {
    if (!Number.isFinite(row.value)) return [];
    const at = row.effectiveAt.toISOString();
    const daily = row.effectivePrecision === "day";
    if (
      daily
        ? at.slice(0, 10) !== day
        : row.effectivePrecision !== "instant" || !inLocalDay(row.effectiveAt, bounds)
    )
      return [];
    return [
      importedObservation(row, index, day, datasetKey.get(row.datasetId) ?? "import"),
    ];
  });
}

export function connectedObservations(bundle: unknown) {
  if (
    !bundle ||
    typeof bundle !== "object" ||
    Reflect.get(bundle, "resourceType") !== "Bundle"
  )
    return [];
  return ((bundle as Bundle).entry ?? []).flatMap((entry, index) => {
    if (entry.resource?.resourceType !== "Observation") return [];
    return [{ resource: entry.resource as Observation, index }];
  });
}

/** Recap's rule for a night, by its time in bed; Oura's own word for a nap goes first. */
const isNight = (
  sleep: Observation,
  from: number,
  minutes: number,
  zone: string,
): boolean => {
  const [hour, minute] = localClock(new Date(from), zone).time.split(":").map(Number);
  return (
    !NEVER_A_NIGHT.has(sleep.code.text) &&
    isNightSleep({ minutes, startsAt: (hour ?? 0) * 60 + (minute ?? 0) })
  );
};

/** `connectedDayObservations`, each with the sleep it belongs to. */
export function connectedDayReadings(
  bundle: unknown,
  source: string,
  day: string,
  zone: string,
): SleepReading[] {
  const bounds = localDayBounds(day, zone);
  return connectedObservations(bundle).flatMap(({ resource, index }) => {
    const coding =
      resource.code.coding?.find(({ system }) => system === LOINC_SYSTEM) ??
      resource.code.coding?.[0];
    const from = Date.parse(resource.effectivePeriod?.start ?? "");
    const to = Date.parse(resource.effectivePeriod?.end ?? "");
    const hasPeriod = Number.isFinite(from) && Number.isFinite(to) && to > from;
    const duration = hasPeriod ? (to - from) / 60_000 : 0;
    const interval =
      hasPeriod &&
      duration < 23 * 60 &&
      coding?.system === LOINC_SYSTEM &&
      coding.code === MEASURES.steps.code;
    const time = resource.effectiveDateTime;
    const dateOnly = time !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(time);
    const identity = identityCoding(resource.code.coding);
    const localDay = dateOnly
      ? time
      : !hasPeriod &&
          time &&
          /^\d{4}-\d{2}-\d{2}T/.test(time) &&
          isDailyRecord(identity?.system, identity?.code)
        ? time.slice(0, 10)
        : null;
    const instant = new Date(
      hasPeriod
        ? interval
          ? from
          : to - 1
        : time && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(time)
          ? Date.parse(time)
          : Number.NaN,
    );
    const belongs = interval
      ? from < bounds.end.getTime() && to > bounds.start.getTime()
      : localDay
        ? localDay === day
        : inLocalDay(instant, bounds);
    if (!belongs) return [];
    const at = localDay ? `${localDay}T00:00:00.000Z` : instant.toISOString();
    const sleep =
      hasPeriod && isSleepRecord(identity?.system, identity?.code)
        ? { night: isNight(resource, from, duration, zone), from, to }
        : null;
    return [resource, ...(resource.component ?? [])].flatMap(
      (record, part): SleepReading[] => {
        const { valueQuantity, code } = record;
        const value = valueQuantity?.value;
        if (value === undefined || !Number.isFinite(value)) return [];
        const sensor = part === 0 && isSensorGlucose(resource, coding);
        const term = sensor
          ? { system: LOINC_SYSTEM, code: SENSOR_GLUCOSE_LOINC }
          : identityCoding(code.coding);
        const label = sensor
          ? "Sensor glucose"
          : code.text || term?.display || term?.code;
        if (!label) return [];
        const unit = valueQuantity?.code || valueQuantity?.unit || "";
        const row: DayObservation = {
          id: `${source}:${index}:${part}`,
          sourceId: `wearable:${source}`,
          source,
          provenance: isOuraScore(term?.system, unit) ? "derived" : "measured",
          codeSystem: term?.system ?? null,
          code: term?.code ?? null,
          label,
          unit,
          day,
          at,
          value,
          timing:
            interval && part === 0
              ? "interval"
              : hasPeriod || localDay
                ? "day"
                : "observation",
          interval_min: interval && part === 0 ? duration : 0,
        };
        return [{ row, sleep }];
      },
    );
  });
}

export const connectedDayObservations = (
  ...day: Parameters<typeof connectedDayReadings>
): DayObservation[] => connectedDayReadings(...day).map(({ row }) => row);
