import { YOUR_DAY_PANELS_PREFIX } from "@/infrastructure/personal-browser-memory";

import {
  chartMemoryKey,
  type ChartDigest,
  type ChartStorage,
} from "./your-day-chart-memory";
import { type YourDayChartId } from "./your-day-charts";

/**
 * Saved panels: named chart sets a person keeps on Your Day (#944). Kept in
 * this browser's localStorage under one key per subject (a SHA-256 of the
 * subject ref, as the chart choice is, #1019). A panel holds a name and chart
 * ids only, never a reading; locking the vault and Unlink forget them.
 */
export type SavedPanel = Readonly<{
  name: string;
  charts: readonly YourDayChartId[];
}>;

export const PANEL_MIN_CHARTS = 1;
export const PANEL_MAX_CHARTS = 6;
export const PANEL_NAME_MAX = 40;
/** Saving one more drops the oldest. */
export const PANEL_LIMIT = 12;

export type PanelProblem = "name" | "empty" | "tooMany" | "unsupported";

/** The name as it is kept: spaces collapsed and trimmed. */
export const panelName = (name: string): string => name.replace(/\s+/g, " ").trim();

/**
 * Why a set cannot be saved, or `null` when it can: a name of one to forty
 * characters, and one to six distinct charts the picker offers.
 */
export const panelProblem = (
  name: string,
  charts: readonly YourDayChartId[],
  supported: ReadonlySet<YourDayChartId>,
): PanelProblem | null => {
  // The charts first: the picker shows their problem before a name is typed.
  const distinct = new Set(charts);
  if (distinct.size < PANEL_MIN_CHARTS) return "empty";
  if (distinct.size > PANEL_MAX_CHARTS) return "tooMany";
  if ([...distinct].some((id) => !supported.has(id))) return "unsupported";
  const kept = panelName(name);
  if (kept.length === 0 || kept.length > PANEL_NAME_MAX) return "name";
  return null;
};

const samePanelName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;

/**
 * The list with this panel saved: a panel of the same name (case aside) is
 * replaced, the new one goes first, and the oldest past the limit go.
 */
export const withPanel = (
  panels: readonly SavedPanel[],
  panel: SavedPanel,
): SavedPanel[] => {
  const name = panelName(panel.name);
  return [
    { name, charts: [...new Set(panel.charts)] },
    ...panels.filter((one) => !samePanelName(one.name, name)),
  ].slice(0, PANEL_LIMIT);
};

export const withoutPanel = (panels: readonly SavedPanel[], name: string): SavedPanel[] =>
  panels.filter((one) => !samePanelName(one.name, name));

/**
 * The stored list, keeping only well-formed panels: a usable name and one to
 * six string ids. Ids are kept even when today's data cannot draw them.
 */
export const parsePanels = (raw: string | null): SavedPanel[] => {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const panels: SavedPanel[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const { name, charts } = item as Record<string, unknown>;
    if (typeof name !== "string" || !Array.isArray(charts)) continue;
    const kept = panelName(name);
    const ids = [
      ...new Set(charts.filter((id): id is YourDayChartId => typeof id === "string")),
    ];
    if (kept.length === 0 || kept.length > PANEL_NAME_MAX) continue;
    if (ids.length < PANEL_MIN_CHARTS || ids.length > PANEL_MAX_CHARTS) continue;
    if (panels.some((one) => samePanelName(one.name, kept))) continue;
    panels.push({ name: kept, charts: ids });
  }
  return panels.slice(0, PANEL_LIMIT);
};

export const panelMemoryKey = (subjectRef: string, digest?: ChartDigest) =>
  chartMemoryKey(subjectRef, digest, YOUR_DAY_PANELS_PREFIX);

export const readPanels = (storage: ChartStorage | null, key: string): SavedPanel[] => {
  try {
    return parsePanels(storage?.getItem(key) ?? null);
  } catch {
    return [];
  }
};

/** Returns whether the list was stored. */
export const savePanels = (
  storage: ChartStorage | null,
  key: string,
  panels: readonly SavedPanel[],
): boolean => {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(panels));
    return true;
  } catch {
    return false;
  }
};

/** The charts of a panel the picker offers now, in the panel's order. */
export const panelChartsOnOffer = (
  panel: SavedPanel,
  supported: ReadonlySet<YourDayChartId>,
): YourDayChartId[] => panel.charts.filter((id) => supported.has(id));
