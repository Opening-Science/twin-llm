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
  pillWords,
  readActivity,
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
