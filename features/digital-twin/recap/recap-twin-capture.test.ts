import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { stepSweep, sweepAtRest, SWEEP_SECONDS } from "../anatomy/sweep-step";
import {
  connectTwin,
  createCaptureWait,
  createTwinReporter,
  saveOutcome,
  saveStillWanted,
  showCard,
} from "./recap-twin-capture";

const still = () => "data:image/png;base64,synthetic";

/** The closing card's sweep from the organs back up, frame by frame at `fps`. */
const sweepUp = (fps: number) => {
  let progress = 1;
  const rests: boolean[] = [];
  for (let frame = 0; frame < fps * 10; frame++) {
    const step = stepSweep({
      progress,
      ready: true,
      wanted: 0,
      delta: 1 / fps,
      reduced: false,
      arriving: false,
      arriveSwept: false,
      newBody: false,
    });
    rests.push(sweepAtRest(step.progress, step.goal));
    progress = step.progress;
  }
  return { rests, firstRest: rests.indexOf(true), progress };
};

describe("when the sweep is at rest comes from the drawing, not a clock", () => {
  test("at 60 frames a second it rests once the sweep is done, not before", () => {
    const { rests, firstRest, progress } = sweepUp(60);
    expect(progress).toBe(0);
    expect(rests.slice(0, firstRest).every((rest) => !rest)).toBe(true);
    expect((firstRest + 1) / 60).toBeGreaterThanOrEqual(SWEEP_SECONDS - 1e-9);
  });

  test("a slow renderer (5 frames a second) sweeps for longer, and is waited for", () => {
    const { firstRest, progress } = sweepUp(5);
    expect(progress).toBe(0);
    // Each frame steps at most 0.1 s: the 12th frame (2.4 s) draws the end and is the first at rest.
    expect(firstRest + 1).toBe(12);
    expect((firstRest + 1) / 5).toBe(SWEEP_SECONDS * 2);
  });
});

describe("Save waits for a twin at rest", () => {
  test("a twin at rest is saved at once, at either end", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: false });
    expect(await wait.next(10)).toBe(still);
  });

  test("a paused card draws no twin: nothing to wait for", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: null, moving: false });
    const started = Date.now();
    expect(await wait.next(1000)).toBeNull();
    expect(Date.now() - started).toBeLessThan(100);
  });

  test("Save in the middle of the sweep gets the twin once it rests", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: true });
    const saved = wait.next(1000);
    setTimeout(() => wait.set({ capture: still, moving: false }), 20);
    expect(await saved).toBe(still);
  });

  test("never hangs: a twin still moving in time saves the card without it", async () => {
    const wait = createCaptureWait();
    wait.set({ capture: still, moving: true });
    expect(await wait.next(20)).toBeNull();
    wait.set({ capture: still, moving: false });
    expect(await wait.next(10)).toBe(still);
  });
});

describe("RecapTwin's wiring, from the drawing to Save", () => {
  const wired = () => {
    const wait = createCaptureWait();
    const reporter = createTwinReporter();
    reporter.to((twin) => wait.set(twin));
    reporter.capture(still);
    reporter.drawn("drawn");
    return { wait, reporter };
  };

  test("a sweep reported moving holds Save; reported at rest lets it go", async () => {
    const { wait, reporter } = wired();
    reporter.rest(false);
    const saved = wait.next(1000);
    let done = false;
    void saved.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(done).toBe(false);
    reporter.rest(true);
    expect(await saved).toBe(still);
  });

  test("a twin at rest is handed over at once", async () => {
    const { wait, reporter } = wired();
    reporter.rest(true);
    expect(await wait.next(10)).toBe(still);
  });

  test("leaving the card mid-sweep stops the wait at once, with no twin", async () => {
    const { wait, reporter } = wired();
    reporter.rest(false);
    const saved = wait.next(5000);
    const started = Date.now();
    reporter.leave();
    expect(await saved).toBeNull();
    expect(Date.now() - started).toBeLessThan(100);
  });

  test("a Save whose card has gone is dropped", () => {
    expect(saveStillWanted("30d:share", "30d:share")).toBe(true);
    expect(saveStillWanted("30d:share", "7d:share")).toBe(false);
    expect(saveStillWanted("30d:share", "30d:sleep")).toBe(false);
  });

  test("a Save whose Recap was closed is dropped", () => {
    expect(saveStillWanted("30d:share", "")).toBe(false);
    expect(saveStillWanted("", "")).toBe(false);
  });

  test("a frame with no time passed mid-sweep is not rest", () => {
    const step = stepSweep({
      progress: 0.5,
      ready: true,
      wanted: 0,
      delta: 0,
      reduced: false,
      arriving: false,
      arriveSwept: false,
      newBody: false,
    });
    expect(step.progress).toBe(0.5);
    expect(sweepAtRest(step.progress, step.goal)).toBe(false);
  });
});

describe("the anatomy a saved picture shows, for its credit", () => {
  const reported = () => {
    const seen: (string | null | undefined)[] = [];
    const reporter = createTwinReporter();
    reporter.to((twin) => seen.push(twin.organs));
    return { reporter, now: () => seen.at(-1) };
  };

  test("the organs' atlas while they are drawn, and until the sweep has reached the surface", () => {
    const { reporter, now } = reported();
    expect(now()).toBeNull();
    reporter.atlas("bodyparts3d");
    expect(now()).toBeNull();
    reporter.shows("organs");
    expect(now()).toBe("bodyparts3d");
    reporter.shows("both");
    reporter.rest(false);
    expect(now()).toBe("bodyparts3d");
    reporter.shows("body");
    reporter.rest(true);
    expect(now()).toBeNull();
  });

  test("organs that loaded but were never drawn are not in the picture", () => {
    // In a background tab the hold can pass without a frame: the card then
    // starts on the body and stays there, at rest from the first frame.
    const { reporter, now } = reported();
    reporter.atlas("bodyparts3d");
    reporter.shows("body");
    reporter.rest(true);
    expect(now()).toBeNull();
  });

  test("a Save let go by the sweep's end already has the body's credit", async () => {
    const wait = createCaptureWait();
    let organs: string | null | undefined;
    const reporter = createTwinReporter();
    reporter.to((twin) => {
      organs = twin.organs;
      wait.set(twin);
    });
    reporter.capture(still);
    reporter.drawn("drawn");
    reporter.atlas("bodyparts3d");
    reporter.shows("both");
    reporter.rest(false);
    const saved = wait.next(1000).then(() => organs);
    reporter.shows("body");
    reporter.rest(true);
    expect(await saved).toBeNull();
  });

  test("organs drawn before their atlas is known hold Save until it is", async () => {
    const wait = createCaptureWait();
    const reporter = createTwinReporter();
    reporter.to((twin) => wait.set(twin));
    reporter.capture(still);
    reporter.drawn("drawn");
    reporter.shows("organs");
    expect(await wait.next(20)).toBeNull();
    reporter.atlas("hra-m");
    expect(await wait.next(20)).toBe(still);
  });

  test("a twin that has left shows none", () => {
    const { reporter, now } = reported();
    reporter.atlas("hra-m");
    reporter.shows("organs");
    reporter.leave();
    expect(now()).toBeNull();
  });
});

describe("a twin still loading is waited for", () => {
  test("Save before the body has drawn gets it once it has", async () => {
    const wait = createCaptureWait();
    const reporter = createTwinReporter();
    reporter.to((twin) => wait.set(twin));
    reporter.capture(still);
    reporter.rest(true);
    const saved = wait.next(1000);
    let done = false;
    void saved.then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(done).toBe(false);
    reporter.drawn("drawn");
    expect(await saved).toBe(still);
  });

  test("a body that failed to load is no twin: nothing to wait for", async () => {
    const wait = createCaptureWait();
    const reporter = createTwinReporter();
    reporter.to((twin) => wait.set(twin));
    reporter.capture(still);
    reporter.drawn("failed");
    expect(await wait.next(1000)).toBeNull();
  });
});

describe("the effects RecapTwin and RecapStory run", () => {
  const source = (file: string) =>
    readFileSync(new URL(`./${file}`, import.meta.url), "utf8").replace(/\s+/g, " ");

  test("RecapTwin: connected, the twin reports; on leaving, Save stops waiting", async () => {
    const wait = createCaptureWait();
    const reporter = createTwinReporter();
    const cleanup = connectTwin(reporter, (twin) => wait.set(twin));
    reporter.capture(still);
    reporter.drawn("drawn");
    reporter.rest(false);
    const saved = wait.next(5000);
    cleanup();
    expect(await saved).toBeNull();
    // Gone for good: a late report from the old twin reaches no one.
    reporter.rest(true);
    expect(await wait.next(10)).toBeNull();
  });

  test("RecapStory: the shown card is known while shown, and none once it goes", () => {
    const shown = { current: "" };
    const cleanup = showCard((key) => (shown.current = key), "30d:share");
    expect(saveStillWanted("30d:share", shown.current)).toBe(true);
    cleanup();
    expect(saveStillWanted("30d:share", shown.current)).toBe(false);
  });

  test("both components run these as their effects", () => {
    expect(source("recap-twin.tsx")).toContain(
      "useEffect( () => (onCapture ? connectTwin(reporter, onCapture) : undefined),",
    );
    expect(source("recap-twin.tsx")).toContain(
      "onSweepRest={onCapture ? reporter.rest : undefined}",
    );
    expect(source("recap-twin.tsx")).toContain(
      "onCapture={onCapture ? reporter.capture : undefined}",
    );
    expect(source("recap-twin.tsx")).toContain(
      "onDrawn={onCapture ? reporter.drawn : undefined}",
    );
    expect(source("recap-story.tsx")).toContain(
      "useEffect( () => showCard(setShownCard, `${recap.period}:${card.id}`),",
    );
    expect(source("recap-story.tsx")).toContain(
      "if (!saveStillWanted(startedOn, shownCardKey.current))",
    );
  });
});

describe("Save never stays on Saving… (saveOutcome)", () => {
  test("saved, not saved, or failed when anything in it throws", async () => {
    expect(await saveOutcome(async () => true)).toBe("done");
    expect(await saveOutcome(async () => false)).toBe("idle");
    expect(
      await saveOutcome(async () => {
        throw new Error("synthetic: context lost");
      }),
    ).toBe("failed");
  });
});
