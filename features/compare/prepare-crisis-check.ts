import { crisisCheckSteps } from "@/infrastructure/crisis-check";

/** Long enough for a key press to be drawn between two steps. */
export const STEP_PAUSE_MS = 20;

/**
 * Prepares the crisis check in small steps after the page has opened. All at
 * once it would hold the page up for about half a second at the first Send.
 * Returns how to stop.
 */
export const prepareCrisisCheck = (
  steps: readonly (() => void)[] = crisisCheckSteps(),
): (() => void) => {
  let next = 0;
  let timer = setTimeout(run, STEP_PAUSE_MS);
  function run() {
    steps[next]?.();
    next += 1;
    if (next < steps.length) timer = setTimeout(run, STEP_PAUSE_MS);
  }
  return () => {
    clearTimeout(timer);
  };
};
