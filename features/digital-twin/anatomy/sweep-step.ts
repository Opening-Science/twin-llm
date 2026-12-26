/**
 * The Body ↔ Organs sweep's timing (#985), the one Twin Recap and the kiosk
 * show: a line sweeps down the body over SWEEP_SECONDS to the organs and back
 * up to the body. Reduced motion cross-fades over FADE_SECONDS instead.
 * `anatomy-layers.tsx` draws it; this is its per-frame step.
 */

export const SWEEP_SECONDS = 1.2;
export const FADE_SECONDS = 0.4;
/** Depth at or past which the two-stop view asks for the organs. */
export const SWEEP_ORGANS_FROM = 1.5;

export type SweepStepInput = Readonly<{
  /** 0 the body, 1 the organs. */
  progress: number;
  /** The atlas is loaded and fitted. */
  ready: boolean;
  wanted: number;
  delta: number;
  reduced: boolean;
  /** The atlas has just become ready. */
  arriving: boolean;
  arriveSwept: boolean;
  /**
   * A different body (the demo, a Vitronic scan, another sex) has replaced
   * the one shown: it starts on its surface, so the organs sweep down again.
   */
  newBody: boolean;
}>;

/** Returns the progress before this frame's step (for redraws) and after it. */
export const stepSweep = ({
  progress,
  ready,
  wanted,
  delta,
  reduced,
  arriving,
  arriveSwept,
  newBody,
}: SweepStepInput): Readonly<{ before: number; progress: number; goal: number }> => {
  const goal = ready && wanted >= SWEEP_ORGANS_FROM ? 1 : 0;
  // Time-true down to 10 fps; below that it slows rather than jumps.
  const step = Math.min(delta, 0.1) / (reduced ? FADE_SECONDS : SWEEP_SECONDS);
  const before = newBody ? 0 : arriving && arriveSwept && goal === 1 ? 1 : progress;
  const next =
    goal > before ? Math.min(goal, before + step) : Math.max(goal, before - step);
  return { before, progress: next, goal };
};

/**
 * Whether the sweep is at rest: it has reached its goal, so the frame drawn
 * shows where it ends. A frame with no time passed mid-sweep is not rest.
 * Taken from the drawing, not a clock: below 10 frames a second the sweep
 * runs slower than SWEEP_SECONDS.
 */
export const sweepAtRest = (progress: number, goal: number): boolean => progress === goal;

/** What a frame of the sweep draws: the body, the organs, or part of each. */
export type SweepShows = "body" | "both" | "organs";

export const sweepShows = (progress: number): SweepShows =>
  progress <= 0 ? "body" : progress >= 1 ? "organs" : "both";

/** The sweep's ease: the line and the cross-fade share it. */
export const easeSweep = (progress: number): number =>
  progress * progress * (3 - 2 * progress);
