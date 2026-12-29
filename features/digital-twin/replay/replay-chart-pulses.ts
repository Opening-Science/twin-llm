import { type ReplayKey } from "@/packages/query-tools/replay/replay-day";

import {
  type ChartGlowCueList,
  createActiveCueSelector,
  normalizeGlowCues,
} from "./replay-glow-cues";
import { type ChartOrganCueList, normalizeOrganCues } from "./replay-organ-cues";

export const NO_ANIMATING_CHARTS: ReadonlySet<string> = new Set();

type ChartCue = Readonly<{ startMs: number; endMs: number; chartId: string }>;

/**
 * The charts whose glow or organ effects hold under the replay cursor, so
 * their cards can show they are animating the Atlas. The cues are the ones
 * the Atlas draws (`normalizeGlowCues`, `normalizeOrganCues`), each kept with
 * its chart. The set keeps its identity until the charts in it change.
 */
export function createAnimatingChartSelector(
  glow: readonly ChartGlowCueList[],
  organ: readonly ChartOrganCueList[],
  selection: ReplayKey,
): (cursorMs: number) => ReadonlySet<string> {
  const tag =
    ({ chartId }: Readonly<{ chartId: string }>) =>
    (cue: Readonly<{ startMs: number; endMs: number }>): ChartCue => ({
      startMs: cue.startMs,
      endMs: cue.endMs,
      chartId,
    });
  const cues = [
    ...glow.flatMap((list) => normalizeGlowCues([list], selection).map(tag(list))),
    ...organ.flatMap((list) => normalizeOrganCues([list], selection).map(tag(list))),
  ];
  const select = createActiveCueSelector<ChartCue>(cues);
  let seen: readonly ChartCue[] | null = null;
  let charts = NO_ANIMATING_CHARTS;
  return (cursorMs) => {
    const active = select(cursorMs);
    if (active === seen) return charts;
    seen = active;
    const next = new Set(active.map(({ chartId }) => chartId));
    const same = next.size === charts.size && [...next].every((id) => charts.has(id));
    if (!same) charts = next.size === 0 ? NO_ANIMATING_CHARTS : next;
    return charts;
  };
}
