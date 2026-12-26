import { type AtlasId } from "@/packages/anatomy/manifest";

import { type TwinCapture } from "../kiosk/kiosk-twin";
import { type TwinDrawn } from "../kiosk/twin-capture";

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

/**
 * What the twin hands Save: its capture, whether it is moving now, and the
 * atlas of the organs a capture would show, for the picture's credit; null
 * once only the body's surface shows.
 */
export type TwinPicture = Readonly<{
  capture: TwinCapture | null;
  moving: boolean;
  organs?: AtlasId | null;
}>;

/**
 * What RecapTwin reports to Save, kept apart from React so its wiring is
 * tested: the capture KioskTwin hands over, whether the drawn sweep is at
 * rest, and on leaving (the card closes, the period changes) a twin that is
 * gone, so a Save waiting on it stops waiting.
 */
export const createTwinReporter = () => {
  let capture: TwinCapture | null = null;
  let atRest = true;
  let drawn: TwinDrawn = "loading";
  let wanted: AtlasId | null = null;
  let organs: AtlasId | null = null;
  let emit: ((twin: TwinPicture) => void) | null = null;
  // A twin still loading is waited for like one that moves; a failed one is none.
  const send = () => {
    const shown = drawn === "failed" ? null : capture;
    emit?.({
      capture: shown,
      moving: shown !== null && (drawn === "loading" || !atRest),
      organs,
    });
  };
  return {
    to(next: (twin: TwinPicture) => void) {
      emit = next;
      send();
    },
    capture(next: TwinCapture | null) {
      capture = next;
      send();
    },
    rest(next: boolean) {
      atRest = next;
      if (next) organs = wanted;
      send();
    },
    /** The organs' atlas; null asks for the surface, reached when the sweep next rests. */
    organs(next: AtlasId | null) {
      wanted = next;
      if (next !== null) organs = next;
      send();
    },
    drawn(next: TwinDrawn) {
      drawn = next;
      send();
    },
    leave() {
      emit?.({ capture: null, moving: false, organs: null });
      emit = null;
    },
  };
};

/**
 * Where a Save ends: done, idle (nothing saved), or failed when anything in
 * it threw, so the button never stays on "Saving…".
 */
export const saveOutcome = async (
  run: () => Promise<boolean>,
): Promise<"done" | "idle" | "failed"> => {
  try {
    return (await run()) ? "done" : "idle";
  } catch {
    return "failed";
  }
};

/**
 * RecapTwin's effect: the reporter reports to `onCapture` while the twin is
 * shown, and says the twin is gone when it leaves (the returned cleanup).
 */
export const connectTwin = (
  reporter: ReturnType<typeof createTwinReporter>,
  onCapture: (twin: TwinPicture) => void,
): (() => void) => {
  reporter.to(onCapture);
  return () => reporter.leave();
};

/**
 * RecapStory's effect: which card is shown, for a Save that waits on its
 * twin; "" again once the card or Recap goes (the returned cleanup).
 */
export const showCard = (setShown: (key: string) => void, key: string): (() => void) => {
  setShown(key);
  return () => setShown("");
};

/**
 * A Save started on one card goes on only if that card is still shown; ""
 * is no card at all (Recap closed).
 */
export const saveStillWanted = (startedOn: string, shownNow: string): boolean =>
  shownNow !== "" && startedOn === shownNow;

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
