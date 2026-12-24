import "server-only";

import { processSingleton } from "@/infrastructure/process-singleton";

import { activityHub } from "./activity-hub";
import {
  type Activity,
  generatorState,
  labelOf,
  NO_PROCESS,
  PAUSABLE,
} from "./activity-model";

/** What the publisher needs of a Synthea generator job: its id and queue state. */
export type GeneratorJob = Readonly<{
  id: string;
  state: Parameters<typeof generatorState>[0];
}>;

/**
 * How features tell the hub about their jobs (docs/activity.md): the
 * scheduler when a task's run starts and ends, the Synthea queue when a
 * generator job changes. The Lab's command-line runs are found by its own
 * watcher (features/lab/lab-activity.ts).
 */

// ─── scheduled tasks ──────────────────────────────────────────────────────

type TaskRun = Readonly<{
  id: string;
  actorId: string;
  skill: string;
  threadId: string | null;
}>;

/** Started runs by task id, so the finish keeps the start's time and id. */
const startedTasks = processSingleton(
  "twinllm.activity.tasks",
  () => new Map<string, Activity>(),
);

export const taskStarted = (task: TaskRun, now: number = Date.now()): void => {
  const activity: Activity = {
    id: `task-${task.id}-${now}`,
    kind: "task",
    state: "running",
    label: labelOf("task", task.skill),
    startedAt: now,
    endedAt: null,
    href: task.threadId === null ? "/customize/tasks" : `/t/${task.threadId}`,
    pausable: PAUSABLE.task,
    notify: false,
    ...NO_PROCESS,
  };
  startedTasks().set(task.id, activity);
  activityHub().publish(task.actorId, activity);
};

/**
 * A run ended: `complete` is done and anything else did not finish. `notify`
 * is the task's own bell for this result, and `threadId` the thread the run
 * wrote to, which a first run only learns as it ends.
 */
export const taskFinished = (
  task: TaskRun,
  ending: Readonly<{ status: string; notify: boolean; threadId: string | null }>,
  now: number = Date.now(),
): void => {
  const started = startedTasks().get(task.id);
  startedTasks().delete(task.id);
  const threadId = ending.threadId ?? task.threadId;
  const base: Activity = started ?? {
    id: `task-${task.id}-${now}`,
    kind: "task",
    state: "running",
    label: labelOf("task", task.skill),
    startedAt: now,
    endedAt: null,
    href: null,
    pausable: PAUSABLE.task,
    notify: false,
    ...NO_PROCESS,
  };
  activityHub().publish(task.actorId, {
    ...base,
    state: ending.status === "complete" ? "done" : "failed",
    endedAt: now,
    href: threadId === null ? "/customize/tasks" : `/t/${threadId}`,
    notify: ending.notify,
  });
};

// ─── Synthea generator ────────────────────────────────────────────────────

/**
 * The generator page is open to anyone, so its jobs carry no owner of their
 * own. The route that starts one names the actor who asked; until it does,
 * the job's newest change waits here and is published with that owner.
 */
const generator = processSingleton("twinllm.activity.generator", () => ({
  /** The owner each started job was claimed for; null for a job nobody signed in started. */
  owners: new Map<string, string | null>(),
  pending: new Map<string, GeneratorJob>(),
  started: new Map<string, number>(),
}));

const publishGenerator = (owner: string, view: GeneratorJob, now: number): void => {
  const state = generatorState(view.state);
  if (state === null) return;
  const startedAt = generator().started.get(view.id) ?? now;
  generator().started.set(view.id, startedAt);
  activityHub().publish(owner, {
    id: `generator-${view.id}`,
    kind: "generator",
    state,
    label: labelOf("generator"),
    startedAt,
    endedAt: state === "running" ? null : now,
    href: "/synthea",
    pausable: PAUSABLE.generator,
    notify: true,
    ...NO_PROCESS,
  });
  if (state !== "running") forget(view.id);
};

const forget = (jobId: string): void => {
  generator().owners.delete(jobId);
  generator().pending.delete(jobId);
  generator().started.delete(jobId);
};

/** The queue's hook: every change of a generator job. */
export const generatorChanged = (view: GeneratorJob, now: number = Date.now()): void => {
  const owner = generator().owners.get(view.id);
  if (owner === undefined) {
    generator().pending.set(view.id, view);
    return;
  }
  if (owner === null) {
    if (generatorState(view.state) !== "running") forget(view.id);
    return;
  }
  publishGenerator(owner, view, now);
};

/** The start route's hook: whose job this is. A job started without a viewer stays out. */
export const claimGenerator = (
  jobId: string,
  actorId: string | null,
  now: number = Date.now(),
): void => {
  const pending = generator().pending.get(jobId);
  generator().pending.delete(jobId);
  generator().owners.set(jobId, actorId);
  if (pending === undefined) return;
  if (actorId === null) {
    if (generatorState(pending.state) !== "running") forget(jobId);
    return;
  }
  publishGenerator(actorId, pending, now);
};
