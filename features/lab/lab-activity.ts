import "server-only";

import { activityHub } from "@/infrastructure/activity/activity-hub";
import {
  type Activity,
  type FileJobState,
  labStep,
} from "@/infrastructure/activity/activity-model";

import { loadEvalRunProcess, loadJobStates } from "./load-jobs";

/**
 * The Lab's command-line runs in the activity tray (docs/activity.md): every
 * ten seconds, while somebody is watching, the evaluation and cohort folders'
 * file times say whether a run is going on, and a change is published with
 * no owner, as the Lab page itself shows these runs to any viewer. An
 * evaluation job also carries its run folder and the process id the runner
 * wrote there, for the Mac companion's pause.
 */

const LOOK_EVERY_MS = 10_000;

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

/** Starts looking; the returned function stops it. */
export const watchLabActivity = (): (() => void) => {
  // Mutable on purpose: the run seen going on, per kind, between looks.
  const running: { evaluation: Activity | null; cohort: Activity | null } = {
    evaluation: null,
    cohort: null,
  };
  const look = async (): Promise<void> => {
    const [[evaluation, cohort], evalProcess] = await Promise.all([
      loadJobStates() as Promise<readonly FileJobState[]>,
      loadEvalRunProcess(),
    ]);
    const now = Date.now();
    (
      [
        ["evaluation", evaluation ?? "none"],
        ["cohort", cohort ?? "none"],
      ] as const
    ).forEach(([kind, state]) => {
      const step = labStep(
        kind,
        running[kind],
        state,
        now,
        kind === "evaluation" ? evalProcess : null,
      );
      running[kind] = step.running;
      if (step.publish !== null) activityHub().publish(null, step.publish);
    });
  };
  const safeLook = () =>
    void look().catch((error: unknown) => {
      console.error("[activity] lab look failed", errorName(error));
    });
  safeLook();
  const timer = setInterval(safeLook, LOOK_EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
};
