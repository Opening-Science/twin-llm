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
}: SweepStepInput): Readonly<{ before: number; progress: number }> => {
  const goal = ready && wanted >= SWEEP_ORGANS_FROM ? 1 : 0;
  // Time-true down to 10 fps; below that it slows rather than jumps.
  const step = Math.min(delta, 0.1) / (reduced ? FADE_SECONDS : SWEEP_SECONDS);
  const before = newBody ? 0 : arriving && arriveSwept && goal === 1 ? 1 : progress;
  const next =
    goal > before ? Math.min(goal, before + step) : Math.max(goal, before - step);
  return { before, progress: next };
};

/** The sweep's ease: the line and the cross-fade share it. */
export const easeSweep = (progress: number): number =>
  progress * progress * (3 - 2 * progress);

/**
 * The see-through skin and bones (#1073) the viewer may keep over the organs
 * at the end of the sweep: they fade in once the sweep has reached the
 * organs, and out again before it sweeps back up to the body.
 */
export const VEIL_SECONDS = 0.6;

/**
 * The depth the sweep is asked for: while the veil is still showing, the
 * organs, so the skin and bones fade out before the line sweeps back up.
 */
export const sweepWanted = (wanted: number, veilProgress: number): number =>
  veilProgress > 0 && wanted < SWEEP_ORGANS_FROM ? SWEEP_ORGANS_FROM : wanted;

export type VeilStepInput = Readonly<{
  /** The viewer chose skin and bones over organs only. */
  on: boolean;
  /** 0 hidden, 1 shown. */
  veilProgress: number;
  /** The sweep's progress after this frame's step. */
  sweepProgress: number;
  ready: boolean;
  wanted: number;
  delta: number;
  newBody: boolean;
}>;

/** The veil's progress after this frame. A new body starts without it. */
export const stepVeil = ({
  on,
  veilProgress,
  sweepProgress,
  ready,
  wanted,
  delta,
  newBody,
}: VeilStepInput): number => {
  if (newBody) return 0;
  const goal = on && ready && wanted >= SWEEP_ORGANS_FROM && sweepProgress >= 1 ? 1 : 0;
  const step = Math.min(delta, 0.1) / VEIL_SECONDS;
  return goal > veilProgress
    ? Math.min(goal, veilProgress + step)
    : Math.max(goal, veilProgress - step);
};
