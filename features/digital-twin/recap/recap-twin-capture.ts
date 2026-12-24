import { SWEEP_SECONDS } from "../anatomy/sweep-step";
import { type TwinCapture } from "../kiosk/kiosk-twin";

/**
 * The closing card's twin is saved only once it has finished moving: its
 * sweep from the organs back up to the body runs SWEEP_SECONDS, and a Save in
 * that window caught the body half cut away. These pieces are pure so the
 * timing is tested rather than trusted.
 */

/** After the sweep's own time, a few frames more for the last one to draw. */
export const SWEEP_SETTLE_MS = SWEEP_SECONDS * 1000 + 200;

/** How long Save waits for a finished twin before saving the card without it. */
export const TWIN_WAIT_MS = 6000;

/**
 * Whether the twin shows its finished state: no sweep (a scan, or a card
 * without one), reduced motion (it shows the end at once), or the sweep has
 * run and settled.
 */
export const twinSettled = (
  state: Readonly<{
    sweeping: boolean;
    reduced: boolean;
    swept: boolean;
    ended: boolean;
  }>,
): boolean => !state.sweeping || state.reduced || (state.swept && state.ended);

/**
 * The finished twin's capture, now or once it comes: `set` hands it in (null
 * while it moves or once it is gone), `next` resolves with it, or with null
 * after `waitMs` so Save never hangs.
 */
export const createCaptureWait = () => {
  let current: TwinCapture | null = null;
  let waiting: ((capture: TwinCapture | null) => void)[] = [];
  return {
    set(capture: TwinCapture | null) {
      current = capture;
      if (capture === null) return;
      const ready = waiting;
      waiting = [];
      for (const resolve of ready) resolve(capture);
    },
    next(waitMs: number = TWIN_WAIT_MS): Promise<TwinCapture | null> {
      if (current !== null) return Promise.resolve(current);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting = waiting.filter((one) => one !== done);
          resolve(null);
        }, waitMs);
        const done = (capture: TwinCapture | null) => {
          clearTimeout(timer);
          resolve(capture);
        };
        waiting.push(done);
      });
    },
  };
};
