import { describe, expect, test } from "bun:test";

import { activityHub } from "./activity-hub";
import { type Activity } from "./activity-model";
import {
  claimGenerator,
  generatorChanged,
  taskFinished,
  taskStarted,
} from "./activity-publish";

/** What the process hub tells its listeners while `act` runs. */
const heard = (
  act: () => void,
): Array<Readonly<{ owner: string | null; job: Activity }>> => {
  const out: Array<Readonly<{ owner: string | null; job: Activity }>> = [];
  const stop = activityHub().subscribe((owner, job) => out.push({ owner, job }));
  act();
  stop();
  return out;
};

describe("scheduled tasks", () => {
  const task = { id: "t1", actorId: "ana", skill: "sleep", threadId: null };

  test("a run starts and ends as one job, with the task's own bell", () => {
    const events = heard(() => {
      taskStarted(task, 100);
      taskFinished(task, { status: "complete", notify: true, threadId: "th9" }, 200);
    });
    expect(events.map((e) => [e.owner, e.job.state])).toEqual([
      ["ana", "running"],
      ["ana", "done"],
    ]);
    const [start, end] = events;
    expect(end!.job.id).toBe(start!.job.id);
    expect(end!.job).toMatchObject({
      label: "Scheduled /sleep",
      startedAt: 100,
      endedAt: 200,
      href: "/t/th9",
      notify: true,
      pausable: false,
      run: null,
      pid: null,
      progress: null,
    });
  });

  test("anything but complete did not finish, and a quiet bell stays quiet", () => {
    const [, end] = heard(() => {
      taskStarted({ ...task, id: "t2" }, 1);
      taskFinished(
        { ...task, id: "t2" },
        { status: "refused", notify: false, threadId: null },
        2,
      );
    });
    expect(end!.job).toMatchObject({
      state: "failed",
      notify: false,
      href: "/customize/tasks",
    });
  });
});

describe("Synthea generator", () => {
  test("a job's changes wait for its owner, then follow them", () => {
    const events = heard(() => {
      generatorChanged({ id: "g1", state: "queued" }, 1);
      generatorChanged({ id: "g1", state: "running" }, 2);
      claimGenerator("g1", "ana", 3);
      generatorChanged({ id: "g1", state: "done" }, 4);
      generatorChanged({ id: "g1", state: "downloaded" }, 5);
    });
    expect(events.map((e) => [e.owner, e.job.state])).toEqual([
      ["ana", "running"],
      ["ana", "done"],
    ]);
    expect(events[1]!.job).toMatchObject({
      id: "generator-g1",
      startedAt: 3,
      endedAt: 4,
    });
  });

  test("a job nobody signed in started shows in no tray", () => {
    const events = heard(() => {
      generatorChanged({ id: "g2", state: "running" }, 1);
      claimGenerator("g2", null, 2);
      generatorChanged({ id: "g2", state: "done" }, 3);
    });
    expect(events).toEqual([]);
  });
});
