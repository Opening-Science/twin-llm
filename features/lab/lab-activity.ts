import "server-only";

import { activityHub } from "@/infrastructure/activity/activity-hub";
import {
  type Activity,
  type FileJobState,
  labStep,
} from "@/infrastructure/activity/activity-model";
import { processSingleton } from "@/infrastructure/process-singleton";

import { loadEvalRunProcess, loadJobStates } from "./load-jobs";

/**
 * The Lab's command-line runs in the activity tray (docs/activity.md): every
 * ten seconds, while somebody is watching, the evaluation and cohort folders'
 * file times say whether a run is going on, and a change is published with
 * no owner, as the Lab page itself shows these runs to any viewer. An
 * evaluation job also carries its run folder, the process id the runner
 * wrote there, for the Mac companion's pause, and its count.
 */

const LOOK_EVERY_MS = 10_000;

/** The run seen going on, per kind, between looks. */
export type LabSeen = { evaluation: Activity | null; cohort: Activity | null };

export type LabWatchDeps = Readonly<{
  loadStates: () => Promise<readonly (FileJobState | undefined)[]>;
  loadEvalProcess: typeof loadEvalRunProcess;
  publish: (activity: Activity) => void;
  now: () => number;
  /**
   * Kept across stops: the hub stops the watcher when the last viewer leaves,
   * and a run still going when the next one arrives is the same job, not a
   * second one beside a first that never ends.
   */
  seen: LabSeen;
  every: (look: () => void) => () => void;
  onError: (error: unknown) => void;
}>;

/** Starts looking with these deps; the returned function stops it. */
export const watchLabActivityWith = (deps: LabWatchDeps): (() => void) => {
  // Mutable on purpose: what this process has seen, between looks and watchers.
  const { seen } = deps;
  const look = async (): Promise<void> => {
    const [[evaluation, cohort], evalProcess] = await Promise.all([
      deps.loadStates(),
      deps.loadEvalProcess(),
    ]);
    const now = deps.now();
    (
      [
        ["evaluation", evaluation ?? "none"],
        ["cohort", cohort ?? "none"],
      ] as const
    ).forEach(([kind, state]) => {
      const step = labStep(
        kind,
        seen[kind],
        state,
        now,
        kind === "evaluation" ? evalProcess : null,
      );
      seen[kind] = step.running;
      if (step.publish !== null) deps.publish(step.publish);
    });
  };
  const safeLook = () => void look().catch(deps.onError);
  safeLook();
  return deps.every(safeLook);
};

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

const labSeen = processSingleton("twinllm.activity.lab-seen", (): LabSeen => ({
  evaluation: null,
  cohort: null,
}));

/** Starts looking; the returned function stops it. */
export const watchLabActivity = (): (() => void) =>
  watchLabActivityWith({
    loadStates: loadJobStates as () => Promise<readonly FileJobState[]>,
    loadEvalProcess: loadEvalRunProcess,
    publish: (activity) => activityHub().publish(null, activity),
    now: Date.now,
    seen: labSeen(),
    every: (look) => {
      const timer = setInterval(look, LOOK_EVERY_MS);
      timer.unref();
      return () => clearInterval(timer);
    },
    onError: (error) => {
      console.error("[activity] lab look failed", errorName(error));
    },
  });
