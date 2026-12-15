import { isSystemId, type SystemId } from "@/packages/anatomy/systems";
import { belongsTo, type ReplayKey } from "@/packages/query-tools/replay/replay-day";

export type AtlasGlowCue = Readonly<{
  color: string;
  intensity: number;
  system?: SystemId;
  /**
   * Narrows `system` to these organ groups on an atlas that has them (HRA), so
   * REM lights the brain, not the spinal cord. Parts without a group
   * (BodyParts3D) still follow `system`.
   */
  groups?: readonly string[];
}>;

export type ReplayGlowCue = AtlasGlowCue & Readonly<{ startMs: number; endMs: number }>;

export type ChartGlowCueList = Readonly<{
  chartId: string;
  selection: ReplayKey;
  cues: readonly ReplayGlowCue[];
}>;

export const NO_GLOW_CUES: readonly ReplayGlowCue[] = [];

export function normalizeGlowCues(
  lists: readonly ChartGlowCueList[],
  selection: ReplayKey,
): readonly ReplayGlowCue[] {
  return lists.flatMap(({ chartId, selection: source, cues }) =>
    belongsTo(source, selection)
      ? cues.filter(({ startMs, endMs, color, intensity, system, groups }, index) => {
          if (
            !Number.isFinite(startMs) ||
            !Number.isFinite(endMs) ||
            startMs >= endMs ||
            !/^#[0-9a-f]{6}$/i.test(color) ||
            !Number.isFinite(intensity) ||
            intensity < 0 ||
            intensity > 1 ||
            (system !== undefined && !isSystemId(system)) ||
            (groups !== undefined &&
              (system === undefined ||
                groups.length === 0 ||
                groups.some((group) => typeof group !== "string")))
          ) {
            console.warn("[replay] Ignoring invalid atlas glow cue", { chartId, index });
            return false;
          }
          return intensity > 0;
        })
      : [],
  );
}

/** A cue that holds over a half-open replay interval. */
export type TimedCue = Readonly<{ startMs: number; endMs: number }>;

/**
 * The cues under the replay cursor. The list keeps its identity while the
 * cursor stays between two boundaries, so a seek within one interval does not
 * re-render what draws them. Shared by the glow and the organ effects.
 */
export function createActiveCueSelector<Cue extends TimedCue>(
  cues: readonly Cue[],
  none: readonly Cue[] = [],
) {
  const boundaries = [
    ...new Set(cues.flatMap(({ startMs, endMs }) => [startMs, endMs])),
  ].sort((a, b) => a - b);
  let interval = -1;
  let active = none;
  return (cursorMs: number): readonly Cue[] => {
    if (
      cursorMs < (boundaries[interval] ?? -Infinity) ||
      cursorMs >= (boundaries[interval + 1] ?? Infinity)
    ) {
      let low = 0;
      let high = boundaries.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (boundaries[mid] <= cursorMs) low = mid + 1;
        else high = mid;
      }
      interval = low - 1;
      const next = cues.filter(
        ({ startMs, endMs }) => startMs <= cursorMs && cursorMs < endMs,
      );
      if (next.length !== active.length || next.some((cue, i) => cue !== active[i])) {
        active = next.length === 0 ? none : next;
      }
    }
    return active;
  };
}

export const createActiveGlowSelector = (cues: readonly ReplayGlowCue[]) =>
  createActiveCueSelector(cues, NO_GLOW_CUES);
