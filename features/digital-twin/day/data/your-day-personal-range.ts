import { type HistoryWindow } from "@/features/wearables/snapshot-history";
import { type Bundle, type BundleEntry, type Observation } from "fhir/r4";

import { personalReadEvent } from "@/infrastructure/personal-read-audit";
import { type AppendInput } from "@/packages/audit/append";
import {
  activityIntervals,
  type ActivityInterval,
} from "@/packages/query-tools/replay/activity-intervals";
import {
  dayAfter,
  dayBefore,
  isCalendarDay,
  localDayBounds,
} from "@/packages/query-tools/replay/local-time";

import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import { type OrganSystem } from "@/packages/anatomy/systems";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { chartUnitFor, unitIdentity } from "../charts/your-day-chart-units";
import {
  anchorMarkerFor,
  MEASURE_SYSTEMS,
  measureKeyFor,
  type YourDayChartId,
} from "../charts/your-day-charts";
import { observationMeasure, type DayObservation } from "../charts/your-day-observations";
import { activityRangeMetric } from "../range/activity-range";
import {
  type RangeAggregation,
  type RangeMetric,
  type RangeProvenance,
} from "../range/range-metrics";
import {
  connectedDayObservations,
  importedObservation,
  importedRowDay,
  type ImportedDayObservation,
} from "./your-day-personal-observations";
import { organsForChart } from "../your-day-organs";
import { type Category } from "@/infrastructure/charts/category-token";
import { readingCategory } from "../charts/your-day-category";

/**
 * A person's own readings over a range in Your Day (#866): one number per
 * measure per day, never the raw samples behind it. Imported rows are read a
 * page at a time and folded into daily buckets as they come, up to a cap; a
 * stopped read says how far it got instead of passing gaps off as no data.
 * Each connected wearable's stored history is read once for the whole range,
 * merged across its syncs (#1053).
 */

const PAGE_ROWS = 5000;
export const RANGE_ROW_LIMIT = 100_000;
/** How many days around an entry's own dates a time zone or period can move it. */
const ENTRY_SPREAD_DAYS = 5;

export type PersonalRangeSummary = Readonly<{
  days: readonly string[];
  metrics: readonly RangeMetric[];
  /** When the row cap stopped the imported read: the last day read in full. */
  importedThrough: string | null;
  /** Connected wearables that gave readings in the range. */
  connected: readonly string[];
}>;

export type PersonalRangeDeps = Readonly<{
  readPersonalObservationPage: (
    userId: string,
    start: Date,
    end: Date,
    take: number,
    afterId: string | null,
  ) => Promise<readonly ImportedDayObservation[]>;
  getOuraHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getWhoopHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getGoogleHealthHistoryBundle: (
    userId: string,
    window: HistoryWindow,
  ) => Promise<unknown>;
  append: (input: AppendInput) => Promise<unknown>;
}>;

type DayBucket = { sum: number; count: number; last: number; lastAt: string };
type Group = {
  id: YourDayChartId;
  provenance: RangeProvenance;
  system: OrganSystem;
  label: string;
  unit: string;
  scale: number;
  source: string;
  imported: boolean;
  aggregation: RangeAggregation;
  organs: readonly string[];
  measure: string;
  category: Category;
  byDay: Map<string, DayBucket>;
};

const aggregationOf = (row: DayObservation): RangeAggregation =>
  row.timing === "interval"
    ? "sum"
    : row.timing === "day"
      ? "last"
      : chartUnitFor(row.unit, row.label, row.code).axis === "count"
        ? "sum"
        : "mean";

const isBundle = (value: unknown): value is Bundle =>
  typeof value === "object" &&
  value !== null &&
  Reflect.get(value, "resourceType") === "Bundle";

/**
 * A bundle's entries by the range days they can belong to, so each day reads
 * only its own few entries; `connectedDayObservations` still decides.
 */
export const entriesByDay = (
  bundle: Bundle,
  inRange: ReadonlySet<string>,
): Map<string, BundleEntry[]> => {
  const byDay = new Map<string, BundleEntry[]>();
  for (const entry of bundle.entry ?? []) {
    if (entry.resource?.resourceType !== "Observation") continue;
    const resource = entry.resource as Observation;
    const stamps = [
      resource.effectiveDateTime,
      resource.effectivePeriod?.start,
      resource.effectivePeriod?.end,
    ]
      .flatMap((stamp) => (stamp ? [stamp.slice(0, 10)] : []))
      .filter(isCalendarDay)
      .sort();
    const first = stamps[0];
    const last = stamps.at(-1);
    if (first === undefined || last === undefined) continue;
    let day = dayBefore(first);
    for (let step = 0; step < ENTRY_SPREAD_DAYS && day <= dayAfter(last); step += 1) {
      if (inRange.has(day)) {
        const list = byDay.get(day);
        if (list) list.push(entry);
        else byDay.set(day, [entry]);
      }
      day = dayAfter(day);
    }
  }
  return byDay;
};

export async function readPersonalRange(
  deps: PersonalRangeDeps,
  actor: string,
  userId: string,
  days: readonly string[],
  zone: string,
): Promise<PersonalRangeSummary> {
  const first = days[0];
  const last = days.at(-1);
  if (first === undefined || last === undefined) {
    return { days, metrics: [], importedThrough: null, connected: [] };
  }
  const inRange = new Set(days);
  const groups = new Map<string, Group>();
  const ids = new Set<string>();
  const markers = listBiomarkers();
  // Named by what the measure is, not by its place in this read, so a pick
  // in the picker still means the same measure in the next range.
  const idOf = (row: DayObservation, unit: string, aggregation: RangeAggregation) => {
    const base = `observations:range:${JSON.stringify([row.source, row.label, unit, aggregation])}`;
    let id = base;
    for (let n = 2; ids.has(id); n += 1) id = `${base}:${n}`;
    ids.add(id);
    return id as YourDayChartId;
  };
  const add = (row: DayObservation, imported: boolean) => {
    if (!inRange.has(row.day) || !Number.isFinite(row.value)) return;
    const key = JSON.stringify([
      row.sourceId,
      row.code === null ? row.label : [row.codeSystem, row.code],
      unitIdentity(row.unit),
      row.timing,
    ]);
    let group = groups.get(key);
    if (!group) {
      const unit = chartUnitFor(row.unit, row.label, row.code);
      const aggregation = aggregationOf(row);
      const measure = measureKeyFor(row);
      const marker = anchorMarkerFor(markers, row);
      const id = idOf(row, unit.label, aggregation);
      group = {
        id,
        provenance: row.provenance,
        system: marker?.systemId ?? (measure && MEASURE_SYSTEMS[measure]) ?? "unassigned",
        label: row.label,
        unit: unit.label,
        scale: unit.scale,
        source: row.source,
        imported,
        aggregation,
        organs: organsForChart({
          id,
          selector: null,
          measure: measure ? MEASURES[measure] : null,
          marker,
          observations: [row],
        }),
        measure: observationMeasure(row),
        category: readingCategory({
          id,
          measure: measure ? MEASURES[measure] : null,
          codeSystem: row.codeSystem,
          code: row.code,
          label: row.label,
        }),
        byDay: new Map(),
      };
      groups.set(key, group);
    }
    const bucket = group.byDay.get(row.day) ?? { sum: 0, count: 0, last: 0, lastAt: "" };
    bucket.sum += row.value;
    bucket.count += 1;
    if (row.at >= bucket.lastAt) {
      bucket.last = row.value;
      bucket.lastAt = row.at;
    }
    group.byDay.set(row.day, bucket);
  };

  const firstBounds = localDayBounds(first, zone);
  const lastBounds = localDayBounds(last, zone);
  const start = new Date(Math.min(firstBounds.start.getTime(), Date.parse(first)));
  const end = new Date(Math.max(lastBounds.end.getTime(), Date.parse(dayAfter(last))));
  // Every stored sync that can hold a day of the range, not only the latest (#1053).
  const window = { from: first, to: last };
  let read = 0;
  let connectedCount = 0;
  let importedThrough: string | null = null;
  const connected: string[] = [];
  // Timed activity levels by day, from Oura workouts and Google Health activity levels.
  const activityByDay = new Map<string, ActivityInterval[]>();
  // Audited even when a read fails partway, with the rows decrypted so far.
  try {
    const [oura, whoop, google] = await Promise.all([
      deps.getOuraHistoryBundle(userId, window),
      deps.getWhoopHistoryBundle(userId, window),
      deps.getGoogleHealthHistoryBundle(userId, window),
    ]);

    // Dataset keys are numbered across pages, so one import stays one source.
    const datasetKey = new Map<string, string>();
    let afterId: string | null = null;
    for (;;) {
      const page = await deps.readPersonalObservationPage(
        userId,
        start,
        end,
        PAGE_ROWS,
        afterId,
      );
      for (const row of page) {
        const day = importedRowDay(row, zone);
        if (day === null) continue;
        let key = datasetKey.get(row.datasetId);
        if (key === undefined) {
          key = `import-set:${datasetKey.size}`;
          datasetKey.set(row.datasetId, key);
        }
        add(importedObservation(row, read, day, key), true);
        read += 1;
      }
      const lastRow = page.at(-1);
      if (page.length < PAGE_ROWS || lastRow === undefined) break;
      if (read >= RANGE_ROW_LIMIT) {
        // The day of the last row read may continue past the cap: drop it and after.
        const stop = importedRowDay(lastRow, zone) ?? last;
        importedThrough = dayBefore(stop);
        for (const group of groups.values()) {
          if (!group.imported) continue;
          for (const day of group.byDay.keys()) if (day >= stop) group.byDay.delete(day);
        }
        break;
      }
      afterId = lastRow.id;
    }

    for (const [bundle, source] of [
      [oura, "Oura"],
      [whoop, "WHOOP"],
      [google, "Google Health"],
    ] as const) {
      if (!isBundle(bundle)) continue;
      let found = false;
      for (const [day, entry] of entriesByDay(bundle, inRange)) {
        for (const row of connectedDayObservations(
          { resourceType: "Bundle", type: "collection", entry },
          source,
          day,
          zone,
        )) {
          add(row, false);
          connectedCount += 1;
          found = true;
        }
      }
      if (found) connected.push(source);
    }

    for (const [bundle, source] of [
      [oura, "Oura"],
      [google, "Google Health"],
    ] as const) {
      if (!isBundle(bundle)) continue;
      for (const [day, entry] of entriesByDay(bundle, inRange)) {
        const intervals = activityIntervals(
          entry.flatMap(({ resource }) =>
            resource?.resourceType === "Observation" ? [resource as Observation] : [],
          ),
          day,
          zone,
        );
        if (intervals.length === 0) continue;
        activityByDay.set(day, [...(activityByDay.get(day) ?? []), ...intervals]);
        connectedCount += intervals.length;
        if (!connected.includes(source)) connected.push(source);
      }
    }
  } finally {
    await deps.append(
      personalReadEvent({ actor, purpose: "day-range", rowCount: read + connectedCount }),
    );
  }

  const metrics = [...groups.values()]
    .sort((a, b) => b.byDay.size - a.byDay.size || a.label.localeCompare(b.label))
    .map((group): RangeMetric => ({
      id: group.id,
      label: group.label,
      unit: group.unit,
      source: group.source,
      aggregation: group.aggregation,
      provenance: group.provenance,
      system: group.system,
      organs: group.organs,
      measure: group.measure,
      category: group.category,
      values: days.map((day) => {
        const bucket = group.byDay.get(day);
        if (!bucket) return null;
        const value =
          group.aggregation === "sum"
            ? bucket.sum
            : group.aggregation === "last"
              ? bucket.last
              : bucket.sum / bucket.count;
        return value * group.scale;
      }),
    }));

  const activity = activityRangeMetric(days, (day) => activityByDay.get(day) ?? []);

  return {
    days,
    metrics: activity ? [...metrics, activity] : metrics,
    importedThrough,
    connected,
  };
}
