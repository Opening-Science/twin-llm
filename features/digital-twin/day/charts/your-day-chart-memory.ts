import { YOUR_DAY_CHARTS_PREFIX } from "@/infrastructure/personal-browser-memory";

import { MAX_YOUR_DAY_CHARTS, type YourDayChartId } from "./your-day-charts";

/**
 * The charts a person picked on Your Day, kept in this browser's localStorage
 * under one key per subject, so two people on one browser keep their own
 * choice (#1019). The key holds a SHA-256 of the subject ref, never the ref;
 * only chart ids are stored, never a reading; locking the vault and Unlink
 * forget them (`personal-browser-memory.ts`). Storage or Web Crypto can be
 * missing or throw (private mode, blocked site data, an insecure origin); the
 * picker then works for this page view only.
 */
export const CHART_MEMORY_PREFIX = YOUR_DAY_CHARTS_PREFIX;

export type ChartStorage = Pick<Storage, "getItem" | "setItem">;
type Digest = (data: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;

const sha256: Digest = (data) => crypto.subtle.digest("SHA-256", data);

/** The storage key for a subject, or `null` when it cannot be hashed here. */
export const chartMemoryKey = async (
  subjectRef: string,
  digest: Digest = sha256,
): Promise<string | null> => {
  try {
    const hash = await digest(new TextEncoder().encode(subjectRef));
    const hex = Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${CHART_MEMORY_PREFIX}${hex}`;
  } catch {
    return null;
  }
};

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
