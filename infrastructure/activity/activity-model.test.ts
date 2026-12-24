import { describe, expect, test } from "bun:test";

import {
  type Activity,
  FINISHED_FOR_MS,
  finishSentence,
  generatorState,
  KEEP,
  LABEL,
  labelOf,
  labStep,
  ordered,
  pillCount,
  pillLabel,
  pillWords,
  progressPercent,
  progressWords,
  readActivity,
  readProgress,
  upsert,
} from "./activity-model";

const job = (over: Partial<Activity> = {}): Activity => ({
  id: "a",
  kind: "generator",
  state: "running",
  label: LABEL.generator,
  startedAt: 1_000,
  endedAt: null,
  href: "/synthea",
  pausable: false,
  notify: true,
  run: null,
  pid: null,
  progress: null,
  ...over,
});

describe("words", () => {
  test("a task names its skill; every other kind is its fixed label", () => {
    expect(labelOf("task", "sleep")).toBe("Scheduled /sleep");
    expect(labelOf("generator")).toBe("Synthea generator run");
    expect(labelOf("evaluation")).toBe("Evaluation run");
    expect(labelOf("cohort")).toBe("Synthea cohort");
  });

  test("a finish says what finished and nothing else", () => {
    expect(finishSentence(job({ state: "done" }))).toBe(
      "Synthea generator run finished.",
    );
    expect(finishSentence(job({ state: "failed" }))).toBe(
      "Synthea generator run did not finish.",
    );
  });

  test("the pill counts running jobs first, then finished ones", () => {
    expect(pillWords([])).toBeNull();
    expect(pillWords([job(), job({ id: "b", state: "done", endedAt: 2 })])).toBe(
      "1 running",
    );
    expect(pillWords([job({ state: "done", endedAt: 2 })])).toBe("1 finished");
  });

  test("the phone's ring counts the same jobs and says them in full", () => {
    expect(pillCount([])).toBeNull();
    expect(pillLabel([])).toBeNull();
    const two = [job(), job({ id: "b" }), job({ id: "c", state: "done", endedAt: 2 })];
    expect(pillCount(two)).toEqual({ count: 2, running: true });
    expect(pillLabel(two)).toBe("2 jobs running");
    expect(pillLabel([job()])).toBe("1 job running");
    const ended = [
      job({ state: "done", endedAt: 2 }),
      job({ id: "b", state: "failed", endedAt: 3 }),
    ];
    expect(pillCount(ended)).toEqual({ count: 2, running: false });
    expect(pillLabel(ended)).toBe("2 jobs finished");
  });
});

test("a job read back may leave out the run and pid, but not give them the wrong type", () => {
  const { run: _run, pid: _pid, ...older } = job();
  expect(readActivity(older)).not.toBeNull();
  expect(readActivity(job({ run: "r1", pid: 7 }))).not.toBeNull();
  expect(readActivity({ ...job(), pid: "7" })).toBeNull();
  expect(readActivity({ ...job(), run: 3 })).toBeNull();
});

describe("the list", () => {
  test("a change replaces the job and moves it to the front", () => {
    const list = upsert(
      [job({ id: "b" }), job()],
      job({ state: "done", endedAt: 5 }),
      10,
    );
    expect(list.map((one) => `${one.id}:${one.state}`)).toEqual(["a:done", "b:running"]);
  });

  test("keeps the newest few, drops finishes older than an hour, never a running job", () => {
    const old = job({ id: "old", state: "done", endedAt: 0 });
    const longRunning = job({ id: "long", startedAt: 0 });
    const now = FINISHED_FOR_MS + 1;
    const list = upsert([old, longRunning], job({ id: "new" }), now);
    expect(list.map((one) => one.id)).toEqual(["new", "long"]);
    const many = Array.from({ length: KEEP + 3 }, (_, i) => job({ id: `j${i}` })).reduce<
      readonly Activity[]
    >((acc, one) => upsert(acc, one, 0), []);
    expect(many).toHaveLength(KEEP);
  });

  test("running jobs come first, then the newest finish", () => {
    const list = ordered([
      job({ id: "early", state: "done", endedAt: 10 }),
      job({ id: "late", state: "done", endedAt: 20 }),
      job({ id: "now" }),
    ]);
    expect(list.map((one) => one.id)).toEqual(["now", "late", "early"]);
  });

  test("reads a job back from the feed and nothing else", () => {
    expect(readActivity(job())).toEqual(job());
    expect(readActivity({ ...job(), kind: "other" })).toBeNull();
    expect(readActivity({ ...job(), pausable: "yes" })).toBeNull();
    expect(readActivity("a")).toBeNull();
  });
});

describe("Lab runs from their files", () => {
  test("a working run starts a job, and its finish or stop ends it", () => {
    const started = labStep("evaluation", null, "working", 100);
    expect(started.publish?.state).toBe("running");
    expect(started.publish?.pausable).toBe(true);
    expect(labStep("evaluation", started.running, "working", 200).publish).toBeNull();
    const done = labStep("evaluation", started.running, "done", 300);
    expect(done.publish).toMatchObject({
      id: started.publish!.id,
      state: "done",
      endedAt: 300,
    });
    expect(done.running).toBeNull();
    expect(
      labStep("cohort", labStep("cohort", null, "working", 1).running, "error", 2).publish
        ?.state,
    ).toBe("failed");
  });

  test("an evaluation job carries its run folder, and its process id only while running", () => {
    const started = labStep("evaluation", null, "working", 100, { run: "r1", pid: null });
    expect(started.publish).toMatchObject({ run: "r1", pid: null });
    // The pid file lands after the first look: the job is published again with it.
    const withPid = labStep("evaluation", started.running, "working", 110, {
      run: "r1",
      pid: 4242,
    });
    expect(withPid.publish).toMatchObject({ id: started.publish!.id, pid: 4242 });
    expect(
      labStep("evaluation", withPid.running, "working", 120, { run: "r1", pid: 4242 })
        .publish,
    ).toBeNull();
    // A finished or stopped run never names a process, even when a stale file is left.
    for (const state of ["done", "error"] as const) {
      const ended = labStep("evaluation", withPid.running, state, 130, {
        run: "r1",
        pid: 4242,
      });
      expect(ended.publish).toMatchObject({ run: "r1", pid: null });
    }
  });

  test("a cohort, a task and a generator job never carry a folder or process", () => {
    expect(labStep("cohort", null, "working", 1).publish).toMatchObject({
      run: null,
      pid: null,
    });
  });

  test("an old finish found at the first look says nothing", () => {
    expect(labStep("evaluation", null, "done", 1).publish).toBeNull();
    expect(labStep("cohort", null, "error", 1).publish).toBeNull();
    expect(labStep("cohort", null, "none", 1).publish).toBeNull();
  });
});

test("a generator job's queue state, as the tray reads it", () => {
  expect(generatorState("queued")).toBe("running");
  expect(generatorState("running")).toBe("running");
  expect(generatorState("done")).toBe("done");
  expect(generatorState("timed-out")).toBe("failed");
  expect(generatorState("downloaded")).toBeNull();
  expect(generatorState("expired")).toBeNull();
});

describe("an evaluation's progress", () => {
  const run = (done: number, total = 650) => ({
    run: "2026-12-22-ollama-x",
    pid: 4242,
    progress: { done, total },
  });

  test("starts with the count, publishes as it grows, and not while it stays", () => {
    const started = labStep("evaluation", null, "working", 100, run(0));
    expect(started.publish?.progress).toEqual({ done: 0, total: 650 });
    const grew = labStep("evaluation", started.running, "working", 200, run(32));
    expect(grew.publish?.progress).toEqual({ done: 32, total: 650 });
    expect(
      labStep("evaluation", grew.running, "working", 300, run(32)).publish,
    ).toBeNull();
  });

  test("a total that lands after the first look is published", () => {
    const started = labStep("evaluation", null, "working", 100, {
      run: "r",
      pid: null,
      progress: null,
    });
    expect(started.publish?.progress).toBeNull();
    const later = labStep("evaluation", started.running, "working", 200, {
      run: "r",
      pid: 7,
      progress: { done: 1, total: 4 },
    });
    expect(later.publish).toMatchObject({ pid: 7, progress: { done: 1, total: 4 } });
  });

  test("a finished run shows all of it; a stopped one keeps the last count", () => {
    const seen = labStep("evaluation", null, "working", 100, run(648)).running;
    expect(labStep("evaluation", seen, "done", 200).publish?.progress).toEqual({
      done: 650,
      total: 650,
    });
    expect(labStep("evaluation", seen, "error", 200).publish?.progress).toEqual({
      done: 648,
      total: 650,
    });
  });

  test("every other kind carries none", () => {
    expect(labStep("cohort", null, "working", 1).publish?.progress).toBeNull();
  });

  test("reads back only whole counts, done never above total", () => {
    expect(readProgress({ done: 3, total: 4 })).toEqual({ done: 3, total: 4 });
    for (const bad of [
      null,
      { done: 5, total: 4 },
      { done: -1, total: 4 },
      { done: 1, total: 0 },
      { done: 1.5, total: 4 },
      { done: "1", total: 4 },
    ]) {
      expect(readProgress(bad)).toBeNull();
    }
    expect(readActivity({ ...job(), progress: { done: 9, total: 4 } })).toBeNull();
    expect(readActivity({ ...job(), progress: undefined })).not.toBeNull();
  });
});

describe("a job's count in the tray", () => {
  test("reads as done of total, with thousands marked", () => {
    expect(progressWords(job({ progress: { done: 32, total: 650 } }))).toBe("32 of 650");
    expect(progressWords(job({ progress: { done: 1200, total: 2600 } }))).toBe(
      "1,200 of 2,600",
    );
    expect(progressWords(job())).toBeNull();
  });

  test("its bar never shows done before the last line", () => {
    expect(progressPercent(job({ progress: { done: 649, total: 650 } }))).toBe(99);
    expect(progressPercent(job({ progress: { done: 650, total: 650 } }))).toBe(100);
    expect(progressPercent(job({ progress: { done: 0, total: 3 } }))).toBe(0);
    expect(progressPercent(job())).toBeNull();
  });
});
