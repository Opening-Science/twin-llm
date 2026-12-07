import { MAX_YOUR_DAY_CHARTS, type YourDayChartId } from "./your-day-charts";

/**
 * The charts a person picked on Your Day, kept in this browser's localStorage
 * under one key per subject, so two people on one browser keep their own
 * choice (#1019). Only chart ids are stored, never a reading. Storage can be
 * missing or throw (private mode, blocked site data); the picker then works
 * for this page view only.
 */
export const CHART_MEMORY_PREFIX = "twinllm.your-day.charts.";

export type ChartStorage = Pick<Storage, "getItem" | "setItem">;

export const chartMemoryKey = (subjectRef: string): string =>
  `${CHART_MEMORY_PREFIX}${subjectRef}`;

/**
 * A stored choice read back against the charts on offer now: unknown ids and
 * repeats dropped, at most six kept. `null` when nothing usable is stored, so
 * the caller keeps its default; an empty list stored on purpose stays empty.
 */
export const parseSavedCharts = (
  raw: string | null,
  known: ReadonlySet<YourDayChartId>,
): YourDayChartId[] | null => {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  const ids = [
    ...new Set(
      value.filter(
        (id): id is YourDayChartId =>
          typeof id === "string" && known.has(id as YourDayChartId),
      ),
    ),
  ].slice(0, MAX_YOUR_DAY_CHARTS);
  // A list that named charts, none of which are offered now, falls back too.
  return value.length > 0 && ids.length === 0 ? null : ids;
};

export const readSavedCharts = (
  storage: ChartStorage | null,
  key: string,
  known: ReadonlySet<YourDayChartId>,
): YourDayChartId[] | null => {
  try {
    return parseSavedCharts(storage?.getItem(key) ?? null, known);
  } catch {
    return null;
  }
};

/** Returns whether the choice was stored. */
export const saveCharts = (
  storage: ChartStorage | null,
  key: string,
  ids: readonly YourDayChartId[],
): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify([...new Set(ids)].slice(0, MAX_YOUR_DAY_CHARTS)));
    return true;
  } catch {
    return false;
  }
};

/** `window.localStorage` itself throws when site data is blocked. */
export const browserChartStorage = (): ChartStorage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};
