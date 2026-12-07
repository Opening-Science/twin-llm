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
export type ChartDigest = (data: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;

const sha256: ChartDigest = (data) => crypto.subtle.digest("SHA-256", data);

/** The storage key for a subject, or `null` when it cannot be hashed here. */
export const chartMemoryKey = async (
  subjectRef: string,
  digest: ChartDigest = sha256,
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

export type ChartMemory = Readonly<{
  /** Apply or Remove: save now, or as soon as the key is known. */
  choose: (ids: readonly YourDayChartId[]) => void;
  /** Settles once the key is known and any restore or pending save is done. */
  ready: Promise<void>;
  /** The page moved on: nothing restores or saves after this. */
  dispose: () => void;
}>;

/**
 * Your Day's memory for one subject. The key is a hash, so it arrives a
 * moment after the page does; a choice made before it arrives wins over the
 * stored one and is saved when the key comes, never loaded over.
 */
export const createChartMemory = ({
  subjectRef,
  known,
  storage,
  onRestore,
  digest,
}: Readonly<{
  subjectRef: string;
  known: ReadonlySet<YourDayChartId>;
  storage: () => ChartStorage | null;
  onRestore: (ids: YourDayChartId[]) => void;
  digest?: ChartDigest;
}>): ChartMemory => {
  let key: string | null = null;
  let pending: readonly YourDayChartId[] | null = null;
  let disposed = false;
  const ready = chartMemoryKey(subjectRef, digest).then((found) => {
    if (disposed || found === null) return;
    key = found;
    if (pending) {
      saveCharts(storage(), key, pending);
      pending = null;
      return;
    }
    const saved = readSavedCharts(storage(), key, known);
    if (saved) onRestore(saved);
  });
  return {
    choose: (ids) => {
      if (disposed) return;
      if (key) saveCharts(storage(), key, ids);
      else pending = ids;
    },
    ready,
    dispose: () => {
      disposed = true;
    },
  };
};
