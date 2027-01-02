import { describe, expect, test } from "bun:test";

import {
  ATTRACT,
  IDLE_RESET_MS,
  KIOSK_START_STATE,
  type KioskEvent,
  type KioskSession,
  kioskSession,
  kioskState,
  type KioskState,
  type KioskStateEvent,
} from "./kiosk-session";

const run = (events: readonly KioskEvent[], beats = 3): KioskSession =>
  events.reduce((session, event) => kioskSession(session, event, beats), ATTRACT);

const press = (nowMs: number): KioskEvent => ({ type: "press", nowMs });
const tick = (nowMs: number): KioskEvent => ({ type: "tick", nowMs });
const voice = (nowMs: number): KioskEvent => ({ type: "voice", nowMs });

describe("kioskSession", () => {
  test("waits in the attract loop until a press", () => {
    expect(run([tick(0), tick(IDLE_RESET_MS * 3)])).toBe(ATTRACT);
    expect(run([{ type: "back", nowMs: 5 }])).toBe(ATTRACT);
  });

  test("a press starts the day on its first beat", () => {
    expect(run([press(1000)])).toEqual({ phase: "day", beat: 0, lastPressMs: 1000 });
  });

  test("each press goes on one beat; back goes back and stops at the first", () => {
    expect(run([press(0), press(10), press(20)])).toEqual({
      phase: "day",
      beat: 2,
      lastPressMs: 20,
    });
    expect(
      run([
        press(0),
        press(10),
        { type: "back", nowMs: 20 },
        { type: "back", nowMs: 30 },
      ]),
    ).toEqual({
      phase: "day",
      beat: 0,
      lastPressMs: 30,
    });
  });

  test("a press on the last beat ends the day", () => {
    expect(run([press(0), press(1), press(2), press(3)])).toBe(ATTRACT);
  });

  test("no press for the idle time goes back to the attract loop, one tick sooner does not", () => {
    expect(run([press(0), tick(IDLE_RESET_MS - 1)])).toEqual({
      phase: "day",
      beat: 0,
      lastPressMs: 0,
    });
    expect(run([press(0), tick(IDLE_RESET_MS)])).toBe(ATTRACT);
  });

  test("a press keeps the visit going from that moment", () => {
    expect(run([press(0), press(IDLE_RESET_MS - 1), tick(IDLE_RESET_MS + 10)])).toEqual({
      phase: "day",
      beat: 1,
      lastPressMs: IDLE_RESET_MS - 1,
    });
  });

  test("speaking keeps the visit going on the same beat, and starts nothing in the attract loop", () => {
    expect(run([press(0), voice(IDLE_RESET_MS - 1), tick(IDLE_RESET_MS + 10)])).toEqual({
      phase: "day",
      beat: 0,
      lastPressMs: IDLE_RESET_MS - 1,
    });
    expect(run([voice(0)])).toBe(ATTRACT);
  });

  test("every way back is the very value it started from, so nothing of the visit is kept", () => {
    const ended = run([press(0), press(1), press(2), press(3)]);
    const idled = run([press(0), press(1), tick(IDLE_RESET_MS + 1)]);
    expect([ended, idled]).toEqual([ATTRACT, ATTRACT]);
    expect(ended).toBe(ATTRACT);
    expect(idled).toBe(ATTRACT);
    expect(Object.isFrozen(ATTRACT)).toBe(true);
  });

  test("a reset goes straight back to the start, from any beat or from the loop", () => {
    expect(run([press(0), press(1), { type: "reset" }])).toBe(ATTRACT);
    expect(run([{ type: "reset" }])).toBe(ATTRACT);
  });

  test("a day without beats never leaves the attract loop", () => {
    expect(run([press(0), press(1)], 0)).toBe(ATTRACT);
  });
});

describe("kioskState: help over the session", () => {
  const play = (events: readonly KioskStateEvent[], beats = 3): KioskState =>
    events.reduce((state, event) => kioskState(state, event, beats), KIOSK_START_STATE);
  const help: KioskStateEvent = { type: "help", language: "de" };
  const back = (nowMs: number): KioskEvent => ({ type: "back", nowMs });

  test("without help a press works as before", () => {
    expect(play([press(0), press(10)])).toEqual({
      session: { phase: "day", beat: 1, lastPressMs: 10 },
      help: null,
      closed: 0,
    });
  });

  test("on the start screen the first press only closes the help, the next starts the day", () => {
    for (const first of [press(5), back(5)]) {
      expect(play([help, first])).toEqual({ session: ATTRACT, help: null, closed: 1 });
    }
    expect(play([help, press(5), press(6)]).session).toEqual({
      phase: "day",
      beat: 0,
      lastPressMs: 6,
    });
  });

  test("during the day the first press only closes the help, on the last moment too", () => {
    for (const first of [press(50), back(50)]) {
      expect(play([press(0), press(10), help, first])).toEqual({
        session: { phase: "day", beat: 1, lastPressMs: 50 },
        help: null,
        closed: 1,
      });
    }
    expect(play([press(0), press(1), press(2), help, press(50)]).session).toEqual({
      phase: "day",
      beat: 2,
      lastPressMs: 50,
    });
  });

  test("going back to the start takes the help along, by Escape or by idling", () => {
    expect(play([help, { type: "reset" }]).help).toBeNull();
    expect(play([press(0), help, { type: "reset" }])).toEqual(KIOSK_START_STATE);
    expect(play([press(0), help, tick(IDLE_RESET_MS)])).toEqual(KIOSK_START_STATE);
  });

  test("help gone by itself leaves the next press as it was", () => {
    const gone: KioskStateEvent = { type: "help", language: null };
    expect(play([press(0), help, gone, press(9)]).session).toEqual({
      phase: "day",
      beat: 1,
      lastPressMs: 9,
    });
  });

  test("speaking or a tick while help is up keeps it", () => {
    expect(play([press(0), help, voice(5), tick(6)]).help).toBe("de");
  });
});
