/**
 * The activity tray's jobs (docs/activity.md): long work the person started,
 * or the Lab's command-line runs, as the shell tray, the browser notification
 * and the local events feed show them.
 *
 * A job carries fixed words only. Its label comes from the table below, and
 * a scheduled task adds its skill's name, as the task toast already does. A
 * job never holds a health value, a question, an answer, a file name or a
 * person's name, so every place that shows one can show all of it.
 *
 * Pure: the hub keeps the list, the sources feed it, the routes send it.
 */

/** The kinds of job, as the feed names them. New kinds are added, never renamed. */
export const ACTIVITY_KINDS = ["task", "generator", "evaluation", "cohort"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_STATES = ["running", "done", "failed"] as const;
export type ActivityState = (typeof ACTIVITY_STATES)[number];

export type Activity = Readonly<{
  /** Stable for one run: the same id moves from running to done or failed. */
  id: string;
  kind: ActivityKind;
  state: ActivityState;
  /** From `LABEL`, plus a task's skill: "Scheduled /sleep". */
  label: string;
  /** Epoch ms. */
  startedAt: number;
  endedAt: number | null;
  /** Where the result is in the app, as a path; null when there is none. */
  href: string | null;
  /**
   * Whether the run is an operating-system process of its own that the Mac
   * companion may pause and resume by its process id. Nothing here pauses.
   */
  pausable: boolean;
  /**
   * Whether a finish may raise a notification outside the page. A scheduled
   * task follows its own bell; the rest always may, once the person has
   * switched notifications on.
   */
  notify: boolean;
  /**
   * The run's own folder name under `evaluation/runs/`, for an evaluation run;
   * null for every other kind.
   */
  run: string | null;
  /**
   * The operating-system process id of a running evaluation, read from the
   * `pid` file its runner writes; null once the job is not running, when the
   * file is missing, and for every other kind. A process id can be reused
   * after a crash, so whoever pauses checks the process first.
   */
  pid: number | null;
  /**
   * How far a job has got: result lines written out of the total the runner
   * announced, for an evaluation run; null when either is unknown, and for
   * every other kind. Counts only, never what the lines say.
   */
  progress: Progress | null;
}>;

/** Done out of total, both whole numbers, done never above total. */
export type Progress = Readonly<{ done: number; total: number }>;

/** No folder, process or count: what every job but a running evaluation carries. */
export const NO_PROCESS: Readonly<{ run: null; pid: null; progress: null }> = {
  run: null,
  pid: null,
  progress: null,
};

/** A count read back, or null when it is not one: whole numbers, 0 ≤ done ≤ total, total > 0. */
export const readProgress = (value: unknown): Progress | null => {
  if (typeof value !== "object" || value === null) return null;
  const { done, total } = value as Record<string, unknown>;
  return Number.isInteger(done) &&
    Number.isInteger(total) &&
    (total as number) > 0 &&
    (done as number) >= 0 &&
    (done as number) <= (total as number)
    ? { done: done as number, total: total as number }
    : null;
};

const sameProgress = (a: Progress | null, b: Progress | null): boolean =>
  a === b || (a !== null && b !== null && a.done === b.done && a.total === b.total);

/** The fixed name of each kind. */
export const LABEL: Readonly<Record<ActivityKind, string>> = {
  task: "Scheduled",
  generator: "Synthea generator run",
  evaluation: "Evaluation run",
  cohort: "Synthea cohort",
};

/** Command-line runs are processes of their own; the rest run inside the server. */
export const PAUSABLE: Readonly<Record<ActivityKind, boolean>> = {
  task: false,
  generator: false,
  evaluation: true,
  cohort: true,
};

/** A task's label: "Scheduled /sleep". The skill name is all it adds. */
export const labelOf = (kind: ActivityKind, skill: string | null = null): string =>
  kind === "task" && skill !== null ? `${LABEL.task} /${skill}` : LABEL[kind];

/** The words of a finish, for the tray and the notification. Nothing else. */
export const finishSentence = (activity: Activity): string =>
  activity.state === "done"
    ? `${activity.label} finished.`
    : activity.state === "failed"
      ? `${activity.label} did not finish.`
      : `${activity.label} is running.`;

/** How many jobs one person keeps, newest first, and how long a finished one stays. */
export const KEEP = 12;
export const FINISHED_FOR_MS = 60 * 60_000;

/** Whether a job still belongs in the list: running, or finished within the hour. */
export const isFresh = (activity: Activity, now: number): boolean =>
  activity.endedAt === null || now - activity.endedAt <= FINISHED_FOR_MS;

/**
 * The list after one job changed: the job replaces its earlier self and goes
 * to the front; finished jobs older than an hour and anything past `KEEP`
 * drop off. A running job is never dropped for age.
 */
export const upsert = (
  list: readonly Activity[],
  next: Activity,
  now: number,
): readonly Activity[] =>
  [next, ...list.filter((one) => one.id !== next.id)]
    .filter((one) => isFresh(one, now))
    .slice(0, KEEP);

/** Running jobs first, then the newest finish. */
export const ordered = (list: readonly Activity[]): readonly Activity[] =>
  [...list].sort((a, b) =>
    a.state === "running" && b.state !== "running"
      ? -1
      : b.state === "running" && a.state !== "running"
        ? 1
        : (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt),
  );

/** A job read back from the feed; null for anything that is not one. */
export const readActivity = (value: unknown): Activity | null => {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const ok =
    typeof v.id === "string" &&
    ACTIVITY_KINDS.includes(v.kind as ActivityKind) &&
    ACTIVITY_STATES.includes(v.state as ActivityState) &&
    typeof v.label === "string" &&
    typeof v.startedAt === "number" &&
    (v.endedAt === null || typeof v.endedAt === "number") &&
    (v.href === null || typeof v.href === "string") &&
    typeof v.pausable === "boolean" &&
    typeof v.notify === "boolean" &&
    (v.run === undefined || v.run === null || typeof v.run === "string") &&
    (v.pid === undefined || v.pid === null || typeof v.pid === "number") &&
    (v.progress === undefined ||
      v.progress === null ||
      readProgress(v.progress) !== null);
  return ok ? (v as unknown as Activity) : null;
};

/** What the tray's closed pill says: "1 running", "2 finished", or nothing. */
export const pillWords = (list: readonly Activity[]): string | null => {
  const running = list.filter((one) => one.state === "running").length;
  if (running > 0) return `${running} running`;
  return list.length === 0 ? null : `${list.length} finished`;
};

/**
 * The pill's number and state, for the phone's ring in the header row: the
 * running jobs while any run, else all of them (finished or failed), or null.
 */
export const pillCount = (
  list: readonly Activity[],
): Readonly<{ count: number; running: boolean }> | null => {
  const running = list.filter((one) => one.state === "running").length;
  if (running > 0) return { count: running, running: true };
  return list.length === 0 ? null : { count: list.length, running: false };
};

/** What the pill says to a screen reader: "1 job running", "2 jobs finished". */
export const pillLabel = (list: readonly Activity[]): string | null => {
  const pill = pillCount(list);
  if (pill === null) return null;
  const jobs = pill.count === 1 ? "job" : "jobs";
  return `${String(pill.count)} ${jobs} ${pill.running ? "running" : "finished"}`;
};

/** A job's count in words, such as "32 of 650", or null without one. */
export const progressWords = (activity: Activity): string | null => {
  if (activity.progress === null) return null;
  const count = (n: number) => n.toLocaleString("en-GB");
  return `${count(activity.progress.done)} of ${count(activity.progress.total)}`;
};

/** How much of a job's count is done, 0 to 100, or null without one. */
export const progressPercent = (activity: Activity): number | null =>
  activity.progress === null
    ? null
    : Math.floor((activity.progress.done / activity.progress.total) * 100);

/** A Lab file job's state, as `loadJobStates` reads it from file times. */
export type FileJobState = "done" | "working" | "error" | "none";

/**
 * One look at a Lab command-line run: the job to publish, if anything changed,
 * and the run that is going on now. A run seen working starts a job; the
 * same run seen done or stopped finishes it. Done or stopped runs found
 * without a job seen running are old, and say nothing.
 */
export const labStep = (
  kind: "evaluation" | "cohort",
  running: Activity | null,
  state: FileJobState,
  now: number,
  /** The newest evaluation run's folder, process id and count, when known; null for a cohort. */
  found: Readonly<{
    run: string;
    pid: number | null;
    progress?: Progress | null;
  }> | null = null,
): Readonly<{ publish: Activity | null; running: Activity | null }> => {
  const seen =
    found === null
      ? NO_PROCESS
      : { run: found.run, pid: found.pid, progress: found.progress ?? null };
  if (state === "working") {
    if (running !== null) {
      // The pid and total files can land after the first look, and the count
      // grows: publish whenever any of them changes.
      if (
        running.run === seen.run &&
        running.pid === seen.pid &&
        sameProgress(running.progress, seen.progress)
      ) {
        return { publish: null, running };
      }
      const updated: Activity = { ...running, ...seen };
      return { publish: updated, running: updated };
    }
    const started: Activity = {
      id: `${kind}-${now}`,
      kind,
      state: "running",
      label: labelOf(kind),
      startedAt: now,
      endedAt: null,
      href: kind === "evaluation" ? "/lab/evaluations" : "/lab/jobs",
      pausable: PAUSABLE[kind],
      notify: true,
      ...seen,
    };
    return { publish: started, running: started };
  }
  if (running === null) return { publish: null, running: null };
  // A run is done once meta.json is written, after its last line: all of it.
  // One that stopped keeps the last count seen.
  const done = state === "done";
  const ended: Activity = {
    ...running,
    state: done ? "done" : "failed",
    endedAt: now,
    pid: null,
    progress:
      done && running.progress !== null
        ? { done: running.progress.total, total: running.progress.total }
        : running.progress,
  };
  return { publish: ended, running: null };
};

/** A Synthea generator job's queue state, as the tray reads it; null leaves the job as it is. */
export const generatorState = (
  state:
    "queued" | "running" | "done" | "failed" | "timed-out" | "expired" | "downloaded",
): ActivityState | null =>
  state === "queued" || state === "running"
    ? "running"
    : state === "done"
      ? "done"
      : state === "failed" || state === "timed-out"
        ? "failed"
        : null;
