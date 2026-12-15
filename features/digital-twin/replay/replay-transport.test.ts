import { describe, expect, test } from "bun:test";

import { readingAt } from "@/packages/query-tools/replay/at-time";
import { personalBaseline } from "@/packages/query-tools/replay/baseline";
import {
  DEMO_DST_DAY,
  DEMO_PERSON_A,
  DEMO_PERSON_B,
  DEMO_REFERENCE_DAY,
  demoReplayDay,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { localClock, localInstant } from "@/packages/query-tools/replay/local-time";
import { storyPhases } from "@/packages/query-tools/replay/phases";

import {
  createReplayTransport,
  type ReplayFrameClock,
  type ReplaySpeed,
} from "./replay-transport";

function fakeClock() {
  let time = 0;
  let id = 0;
  const frames = new Map<number, () => void>();
  const clock: ReplayFrameClock = {
    now: () => time,
    request: (frame) => {
      frames.set(++id, frame);
      return id;
    },
    cancel: (frameId) => {
      frames.delete(frameId);
    },
  };

  return {
    clock,
    pending: () => [...frames.values()],
    advance(ms: number, frame = true) {
      time += ms;
      if (!frame) return;
      const ready = [...frames.values()];
      frames.clear();
      for (const tick of ready) tick();
    },
  };
}

function demo(subject: string, date: string) {
  const day = demoReplayDay(subject, date);
  if (day === null) throw new Error("Demo day not found");
  return day;
}

const reference = demo(DEMO_PERSON_A, DEMO_REFERENCE_DAY);
const phases = storyPhases(reference, {
  restingBaseline: personalBaseline(
    demoReplayDays(DEMO_PERSON_A),
    reference,
    "resting_heart_rate",
  ),
});
function setup(selection = reference) {
  const time = fakeClock();
  const transport = createReplayTransport(selection, time.clock);
  const disconnect = transport.connect();
  return { time, transport, disconnect, state: transport.getSnapshot };
}

describe("replay transport", () => {
  test.each([
    ["default", 300_000],
    ["fast", 45_000],
  ] as const)(
    "plays the reference day at %s speed without stopping, story phases included",
    (speed: ReplaySpeed, duration) => {
      const { time, transport, state } = setup();
      // The day has story phases after midnight; the clock does not stop at them.
      const starts = phases
        .map(({ from }) => Date.parse(from))
        .filter((at) => at > state().startMs);
      expect(starts.length).toBeGreaterThan(0);
      transport.actions.setSpeed(speed);
      transport.actions.play();
      let elapsed = 0;
      while (state().status === "playing" && elapsed <= duration + 1_000) {
        const before = state().cursorMs;
        time.advance(20);
        elapsed += 20;
        if (state().status === "playing")
          expect(state().cursorMs).toBeGreaterThan(before);
      }
      expect(elapsed).toBeGreaterThanOrEqual(duration - 20);
      expect(elapsed).toBeLessThanOrEqual(duration + 20);
      expect(state()).toMatchObject({ status: "ended", cursorMs: state().endMs - 1 });
      expect(time.pending()).toHaveLength(0);
    },
  );

  test("advances on the first frame after Play and Replay", () => {
    const { time, transport, state } = setup();
    for (const start of [transport.actions.play, transport.actions.replay]) {
      start();
      expect(state()).toMatchObject({ status: "playing", cursorMs: state().startMs });
      time.advance(16);
      expect(state().cursorMs).toBeGreaterThan(state().startMs);
    }
  });

  test("publishes a seek to every subscriber immediately, including while paused", () => {
    const { transport, state, time } = setup();
    const cursorMs = localInstant(reference.day, "18:35", reference.time_zone).getTime();
    const observations: { at: number; bpm: number | null }[] = [];
    transport.subscribe(() => {
      const { cursorMs } = state();
      const reading = readingAt(reference, { stream: "heart_rate" }, new Date(cursorMs));
      observations.push({
        at: cursorMs,
        bpm: reading.state === "available" ? reading.reading.value : null,
      });
    });
    const unsubscribe = transport.subscribe(() =>
      expect(state().cursorMs).toBe(cursorMs),
    );
    transport.actions.seek(cursorMs);
    expect(observations).toEqual([{ at: cursorMs, bpm: 167 }]);
    expect(state().status).toBe("paused");
    expect(time.pending()).toHaveLength(0);
    unsubscribe();
    transport.actions.setSpeed("fast");
    expect(observations.at(-1)).toEqual(observations[0]);
    expect(state().cursorMs).toBe(cursorMs);
  });

  test("switches speed without a jump and keeps only one scheduled frame", () => {
    const { time, transport, state } = setup(reference);
    transport.actions.play();
    transport.actions.play();
    time.advance(1_000);
    const slow = state().cursorMs;
    transport.actions.setSpeed("fast");
    expect(state().cursorMs).toBe(slow);
    expect(time.pending()).toHaveLength(1);
    time.advance(1_000);
    expect(state().cursorMs - slow).toBeGreaterThan(slow - state().startMs);
  });

  test("keeps the terminal cursor in the selected day and replays it at the chosen speed", () => {
    const { time, transport, state } = setup(reference);
    const { actions } = transport;
    const { startMs, endMs } = state();
    actions.setSpeed("fast");
    actions.seek(endMs + 100);
    expect(state()).toMatchObject({ status: "paused", cursorMs: endMs - 1 });
    actions.seek(startMs - 100);
    expect(state().cursorMs).toBe(startMs);
    actions.play();
    time.advance(45_000);
    expect(state()).toMatchObject({ status: "ended", cursorMs: endMs - 1 });
    actions.seek(endMs - 60_000);
    expect(state()).toMatchObject({ status: "paused", cursorMs: endMs - 60_000 });
    actions.replay();
    expect(state()).toMatchObject({
      status: "playing",
      cursorMs: startMs,
      speed: "fast",
    });
    expect(() => actions.seek(Number.NaN)).toThrow(RangeError);
  });

  test("steps by 15 elapsed minutes across the repeated local hour", () => {
    const selection = demo(DEMO_PERSON_A, DEMO_DST_DAY);
    const { transport, state } = setup(selection);
    expect(state().endMs - state().startMs).toBe(25 * 3_600_000);
    transport.actions.seek(Date.parse("2026-10-25T00:45:00Z"));
    transport.actions.step(1);
    expect(state().cursorMs).toBe(Date.parse("2026-10-25T01:00:00Z"));
    expect(localClock(new Date(state().cursorMs), selection.time_zone)).toMatchObject({
      time: "02:00",
      offset: "+01:00",
    });
    transport.actions.step(-1);
    expect(state().cursorMs).toBe(Date.parse("2026-10-25T00:45:00Z"));
  });

  test("disconnect invalidates old frames and actions on person/date changes or leaving", () => {
    const old = setup();
    old.transport.actions.play();
    const [late] = old.time.pending();
    old.disconnect();
    expect(old.time.pending()).toHaveLength(0);
    const next = setup(demo(DEMO_PERSON_B, "2026-10-28"));
    const original = old.state();
    late();
    old.transport.actions.replay();
    expect(old.state()).toBe(original);
    expect(old.time.pending()).toHaveLength(0);
    expect(next.state()).toMatchObject({
      selection: { subject_ref: DEMO_PERSON_B, day: "2026-10-28" },
      status: "paused",
    });
    // The old frame also stays invalid if React reconnects this store in Strict Mode.
    old.transport.connect();
    old.transport.actions.play();
    late();
    expect(old.time.pending()).toHaveLength(1);
  });
});

describe("a range of days", () => {
  const span = { start: "2026-10-24", end: "2026-10-26" } as const;
  const range = () => {
    const time = fakeClock();
    const transport = createReplayTransport(reference, time.clock, span);
    const disconnect = transport.connect();
    return { time, transport, disconnect };
  };

  test("runs from the first local midnight to just before the one after the last day", () => {
    const { transport } = range();
    const snapshot = transport.getSnapshot();
    expect(snapshot.multiDay).toBe(true);
    expect(new Date(snapshot.startMs).toISOString()).toBe("2026-10-23T22:00:00.000Z");
    // The 25th has 25 hours in Berlin, so the range is 73 hours long.
    expect(new Date(snapshot.endMs).toISOString()).toBe("2026-10-26T23:00:00.000Z");
  });

  test("plays straight through the days", () => {
    const { time, transport } = range();
    transport.actions.play();
    for (let frame = 0; frame < 400; frame += 1) time.advance(1_000);
    const snapshot = transport.getSnapshot();
    expect(snapshot.status).toBe("ended");
    expect(snapshot.cursorMs).toBe(snapshot.endMs - 1);
  });

  test("an arrow key moves further than in one day, and seeks stay inside the range", () => {
    const { transport } = range();
    const { startMs, endMs } = transport.getSnapshot();
    transport.actions.step(1);
    expect(transport.getSnapshot().cursorMs - startMs).toBe(45 * 60_000);
    transport.actions.seek(endMs + 1);
    expect(transport.getSnapshot().cursorMs).toBe(endMs - 1);
    expect(localClock(new Date(endMs - 1), "Europe/Berlin").day).toBe(span.end);
  });
});
