import { expect, test } from "bun:test";

import type { Activity, FileJobState } from "@/infrastructure/activity/activity-model";

import { type LabSeen, watchLabActivityWith } from "./lab-activity";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a run still going when the watcher starts again stays one job", async () => {
  const published: Activity[] = [];
  const seen: LabSeen = { evaluation: null, cohort: null };
  let state: FileJobState = "working";
  let done = 10;
  let clock = 1_000;
  const looks: Array<() => void> = [];
  const start = () =>
    watchLabActivityWith({
      loadStates: async () => [state, "none"],
      loadEvalProcess: async () => ({
        run: "2026-12-22-run",
        pid: 4242,
        progress: { done, total: 650 },
      }),
      publish: (activity) => published.push(activity),
      now: () => clock,
      seen,
      every: (look) => {
        looks.push(look);
        return () => undefined;
      },
      onError: (error) => {
        throw error;
      },
    });

  // The first viewer opens a page, then leaves.
  const stop = start();
  await settle();
  stop();
  // The next viewer arrives while the run is still going.
  done = 20;
  clock = 2_000;
  start();
  await settle();
  state = "done";
  clock = 3_000;
  looks.at(-1)?.();
  await settle();

  expect(new Set(published.map((one) => one.id)).size).toBe(1);
  expect(published.map((one) => [one.state, one.progress?.done])).toEqual([
    ["running", 10],
    ["running", 20],
    ["done", 650],
  ]);
});
