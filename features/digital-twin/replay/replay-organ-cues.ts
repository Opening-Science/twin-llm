import { belongsTo, type ReplayKey } from "@/packages/query-tools/replay/replay-day";

import { createActiveCueSelector } from "./replay-glow-cues";

/**
 * The organ effects a chart can ask the Atlas for (docs/replay-data.md):
 * - `ripple`: one ring over the organs a lab result maps to, at the time the
 *   sample was taken. A lab is a reading at one moment, so nothing moves
 *   between samples.
 * - `gauge`: contour lines on the organ: the published range's limits and the
 *   reading's position against them. Only with a position.
 * - `sweep`: a band passing down through an organ while it does its job with
 *   the marker (the kidneys filtering sodium), not how well.
 * - `wave`: crests running along the vessel walls, away from or towards a
 *   source organ (lipids and the liver, oxygen and the heart).
 */
export const ORGAN_EFFECTS = ["ripple", "gauge", "sweep", "wave"] as const;
export type OrganEffect = (typeof ORGAN_EFFECTS)[number];

export type AtlasOrganCue = Readonly<{
  effect: OrganEffect;
  /** HRA organ groups (after `normaliseGroup`) the effect draws on. */
  groups: readonly string[];
  color: string;
  /** 0 to 1. Not a position: no effect colours or brightens by how high a value is. */
  intensity: number;
  /** What is shown, in words, for the caption beside the view and screen readers. */
  label: string;
  /**
   * Gauge only, as fractions of the organ's height (0 bottom, 1 top): the
   * reading, and the published limits it has (an open-ended range has one).
   */
  level?: number;
  low?: number;
  high?: number;
  /** Wave only: the organ group the crests leave or run towards. */
  from?: string;
  direction?: "out" | "in";
  /** Ripple only: the sample's time (epoch ms), so charts sampled together ring once. */
  at?: number;
}>;

export type ReplayOrganCue = AtlasOrganCue & Readonly<{ startMs: number; endMs: number }>;

export type ChartOrganCueList = Readonly<{
  chartId: string;
  selection: ReplayKey;
  cues: readonly ReplayOrganCue[];
}>;

export const NO_ORGAN_CUES: readonly ReplayOrganCue[] = [];

const fraction = (value: number | undefined) =>
  value === undefined || (Number.isFinite(value) && value >= 0 && value <= 1);

const valid = (cue: ReplayOrganCue) =>
  Number.isFinite(cue.startMs) &&
  Number.isFinite(cue.endMs) &&
  cue.startMs < cue.endMs &&
  (ORGAN_EFFECTS as readonly string[]).includes(cue.effect) &&
  cue.groups.length > 0 &&
  cue.groups.every((group) => typeof group === "string" && group !== "") &&
  /^#[0-9a-f]{6}$/i.test(cue.color) &&
  Number.isFinite(cue.intensity) &&
  cue.intensity >= 0 &&
  cue.intensity <= 1 &&
  fraction(cue.level) &&
  fraction(cue.low) &&
  fraction(cue.high) &&
  (cue.effect !== "gauge" || cue.level !== undefined) &&
  (cue.effect !== "wave" ||
    (typeof cue.from === "string" && cue.direction !== undefined));

/** The picked charts' cues for this selection, in chart order; a malformed cue is dropped with a warning. */
export function normalizeOrganCues(
  lists: readonly ChartOrganCueList[],
  selection: ReplayKey,
): readonly ReplayOrganCue[] {
  return lists.flatMap(({ chartId, selection: source, cues }) =>
    belongsTo(source, selection)
      ? cues.filter((cue, index) => {
          if (!valid(cue)) {
            console.warn("[replay] Ignoring invalid atlas organ cue", { chartId, index });
            return false;
          }
          return cue.intensity > 0;
        })
      : [],
  );
}

/**
 * What shows at each cue's start: every set of effects the replay shows
 * together, or a larger one (an effect ending only takes away from a set).
 * One pass in time order, so a long range with many readings stays quick; each
 * set keeps the cues' own order.
 */
export function organCueSets(
  cues: readonly ReplayOrganCue[],
): readonly (readonly ReplayOrganCue[])[] {
  const timed = cues
    .map((cue, place) => ({ cue, place }))
    .sort((a, b) => a.cue.startMs - b.cue.startMs);
  const sets: ReplayOrganCue[][] = [];
  let showing: typeof timed = [];
  for (let next = 0; next < timed.length;) {
    const at = timed[next]!.cue.startMs;
    showing = showing.filter(({ cue }) => at < cue.endMs);
    while (timed[next]?.cue.startMs === at) showing.push(timed[next++]!);
    showing.sort((a, b) => a.place - b.place);
    sets.push(showing.map(({ cue }) => cue));
  }
  return sets;
}

export const createActiveOrganSelector = (cues: readonly ReplayOrganCue[]) =>
  createActiveCueSelector(cues, NO_ORGAN_CUES);
