import { type TwinCapture } from "../kiosk/kiosk-twin";

/**
 * The closing card's twin is saved only while it is at rest: its sweep from
 * the organs back up to the body runs over several frames, and a Save in
 * that window caught the body half cut away. When it rests comes from the
 * drawing (AnatomyLayers' `onSweepRest`), not a clock, so a slow renderer
 * that sweeps for longer is waited for too. At rest at either end, organs or
 * body, is a finished picture. Pure, so the waiting is tested, not trusted.
 */

/** How long Save waits for a moving twin to rest before saving without it. */
export const POSTER_TWIN_WAIT_MS = 6000;

/** What the twin hands Save: its capture, and whether it is moving now. */
export type TwinPicture = Readonly<{ capture: TwinCapture | null; moving: boolean }>;

/**
 * The twin's capture at rest, now or once it comes. With no twin at all (a
 * paused card draws none) there is nothing to wait for. A twin still moving
 * after `waitMs` gives null: no picture rather than a half-cut one.
 */
export const createCaptureWait = () => {
  let state: TwinPicture = { capture: null, moving: false };
  let waiting: ((capture: TwinCapture | null) => void)[] = [];
  const settle = (capture: TwinCapture | null) => {
    const ready = waiting;
    waiting = [];
    for (const resolve of ready) resolve(capture);
  };
  return {
    set(next: TwinPicture) {
      state = next;
      if (!next.moving) settle(next.capture);
    },
    next(waitMs: number = POSTER_TWIN_WAIT_MS): Promise<TwinCapture | null> {
      if (!state.moving) return Promise.resolve(state.capture);
      return new Promise((resolve) => {
        const done = (capture: TwinCapture | null) => {
          clearTimeout(timer);
          resolve(capture);
        };
        const timer = setTimeout(() => {
          waiting = waiting.filter((one) => one !== done);
          resolve(null);
        }, waitMs);
        waiting.push(done);
      });
    },
  };
};
