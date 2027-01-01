import type { SpeechLanguage } from "@/infrastructure/speech/contract";

/**
 * The kiosk's session, as a reducer over presses and clock ticks. Pure, so
 * every path back to the attract loop is tested.
 *
 * - `attract`: nobody is at the screen. The twin turns and the screen asks
 *   for a press.
 * - `day`: someone pressed. The day plays beat by beat, a press going on.
 *
 * A press on the last beat ends the day, and so does a stretch with no press
 * (`IDLE_RESET_MS`; speaking counts as a press for this, `voice`) or a reset (staff at the kiosk pressing Escape). Either
 * way the session goes back to exactly `ATTRACT`, the value it started from:
 * nothing of the visit is kept.
 */

export type KioskSession =
  | Readonly<{ phase: "attract" }>
  | Readonly<{ phase: "day"; beat: number; lastPressMs: number }>;

export type KioskEvent =
  | Readonly<{ type: "press"; nowMs: number }>
  | Readonly<{ type: "back"; nowMs: number }>
  | Readonly<{ type: "tick"; nowMs: number }>
  /** Someone is speaking or was just heard: the visit goes on, on the same beat. */
  | Readonly<{ type: "voice"; nowMs: number }>
  | Readonly<{ type: "reset" }>;

export const ATTRACT: KioskSession = Object.freeze({ phase: "attract" });

/** No press for this long and the kiosk goes back to the attract loop. */
export const IDLE_RESET_MS = 60_000;

export const kioskSession = (
  session: KioskSession,
  event: KioskEvent,
  beatCount: number,
): KioskSession => {
  if (event.type === "reset") return ATTRACT;
  if (session.phase === "attract") {
    // A day without beats has nothing to play, so a press leaves the loop running.
    return event.type === "press" && beatCount > 0
      ? { phase: "day", beat: 0, lastPressMs: event.nowMs }
      : session;
  }
  switch (event.type) {
    case "press":
      return session.beat >= beatCount - 1
        ? ATTRACT
        : { phase: "day", beat: session.beat + 1, lastPressMs: event.nowMs };
    case "back":
      return {
        phase: "day",
        beat: Math.max(session.beat - 1, 0),
        lastPressMs: event.nowMs,
      };
    case "voice":
      return { ...session, lastPressMs: event.nowMs };
    case "tick":
      return event.nowMs - session.lastPressMs >= IDLE_RESET_MS ? ATTRACT : session;
  }
};

/**
 * The session, and the help a call for help put over it (`kiosk-voice.tsx`):
 * the language it is shown in, or null. `closed` counts the presses that
 * closed one, so the voice knows to take its help down.
 */
export type KioskState = Readonly<{
  session: KioskSession;
  help: SpeechLanguage | null;
  closed: number;
}>;

export type KioskStateEvent =
  KioskEvent | Readonly<{ type: "help"; language: SpeechLanguage | null }>;

export const KIOSK_START_STATE: KioskState = Object.freeze({
  session: ATTRACT,
  help: null,
  closed: 0,
});

/**
 * `kioskSession` with the help over it. While help is up, a press or a step
 * back only closes it: the day neither starts nor moves, so the next person
 * finds the screen as it was. Going back to the start takes the help along.
 */
export const kioskState = (
  state: KioskState,
  event: KioskStateEvent,
  beatCount: number,
): KioskState => {
  if (event.type === "help") {
    return state.help === event.language ? state : { ...state, help: event.language };
  }
  if (state.help !== null && (event.type === "press" || event.type === "back")) {
    // The press still counts as one for the idle time.
    const session = kioskSession(
      state.session,
      { type: "voice", nowMs: event.nowMs },
      beatCount,
    );
    return { session, help: null, closed: state.closed + 1 };
  }
  const session = kioskSession(state.session, event, beatCount);
  const ended =
    event.type === "reset" ||
    (state.session.phase === "day" && session.phase === "attract");
  if (session === state.session && !(ended && state.help !== null)) return state;
  return { ...state, session, help: ended ? null : state.help };
};
