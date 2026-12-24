import type { SyncDateWindow } from "./sync-window";

/**
 * A full-history sync (#1053): one ordinary sync per window, newest first,
 * through the sync route, so every window gets its own disclosure ledger
 * row and audit row before anything goes to the vendor, exactly as a single
 * sync does. Nothing here talks to a vendor or the ledger; `syncWindow` is
 * the route call, passed in so tests can hand it the real handler on fakes.
 *
 * The walk ends when a window comes back with no dated metric (the vendor
 * has nothing that far back), when a window fails, when the windows run out
 * at the floor, or when the person presses Stop. Stop is read before each
 * window, so the window already on its way finishes and no further request
 * is sent.
 *
 * Each sync stores its window as the newest snapshot, and the dashboard and
 * chat read the newest snapshot. After a walk that stored an older window,
 * the newest window is synced once more, so they keep showing today rather
 * than the oldest window the walk reached. A stopped walk sends nothing
 * more, so it skips this; the person's Refresh does the same job.
 */

export type WindowResult =
  Readonly<{ kind: "stored"; dated: number }> | Readonly<{ kind: "failed" }>;

export type WalkStepState = "done" | "empty" | "failed";

export type WalkStep = Readonly<{ window: SyncDateWindow; state: WalkStepState }>;

export type WalkEnd = "empty" | "floor" | "stopped" | "failed";

export type WalkResult = Readonly<{
  steps: readonly WalkStep[];
  end: WalkEnd;
  /** The closing re-sync of the newest window, or null when none was sent. */
  newest: WalkStepState | null;
}>;

export type WalkDeps = Readonly<{
  /** Newest first, as `historyWindows` gives them. */
  windows: readonly SyncDateWindow[];
  syncWindow: (window: SyncDateWindow) => Promise<WindowResult>;
  stopped: () => boolean;
  /** A window is on its way. */
  onStart?: (window: SyncDateWindow) => void;
  /** A window came back. */
  onStep?: (step: WalkStep) => void;
  /** The closing re-sync of the newest window is on its way. */
  onRefresh?: (window: SyncDateWindow) => void;
}>;

const stepState = (result: WindowResult): WalkStepState =>
  result.kind === "failed" ? "failed" : result.dated > 0 ? "done" : "empty";

const ENDS: Readonly<Record<Exclude<WalkStepState, "done">, WalkEnd>> = {
  empty: "empty",
  failed: "failed",
};

const failed = (): WindowResult => ({ kind: "failed" });

const syncState = async (
  deps: WalkDeps,
  window: SyncDateWindow,
): Promise<WalkStepState> => stepState(await deps.syncWindow(window).catch(failed));

const syncOne = async (
  deps: WalkDeps,
  window: SyncDateWindow,
): Promise<WalkStepState> => {
  deps.onStart?.(window);
  const state = await syncState(deps, window);
  deps.onStep?.({ window, state });
  return state;
};

const walk = async (
  deps: WalkDeps,
  index: number,
  steps: readonly WalkStep[],
): Promise<Readonly<{ steps: readonly WalkStep[]; end: WalkEnd }>> => {
  const window = deps.windows[index];
  if (window === undefined) return { steps, end: "floor" };
  if (deps.stopped()) return { steps, end: "stopped" };
  const state = await syncOne(deps, window);
  const next = [...steps, { window, state }];
  return state === "done"
    ? walk(deps, index + 1, next)
    : { steps: next, end: ENDS[state] };
};

/** A window after the first was stored (an empty one too), so the newest snapshot is old. */
const storedOlder = (steps: readonly WalkStep[]): boolean =>
  steps.slice(1).some((step) => step.state !== "failed");

export const walkHistory = async (deps: WalkDeps): Promise<WalkResult> => {
  const { steps, end } = await walk(deps, 0, []);
  const newestWindow = deps.windows[0];
  const refresh =
    end !== "stopped" &&
    !deps.stopped() &&
    newestWindow !== undefined &&
    storedOlder(steps);
  if (!refresh) return { steps, end, newest: null };
  deps.onRefresh?.(newestWindow);
  return { steps, end, newest: await syncState(deps, newestWindow) };
};

/**
 * The route's answer as a window result. Only a 2xx with a dated count is
 * stored; anything else is a failure, whose text the person never sees.
 */
export const readWindowResult = (ok: boolean, body: unknown): WindowResult => {
  if (!ok || typeof body !== "object" || body === null) return { kind: "failed" };
  const dated: unknown = Reflect.get(body, "datedMetricCount");
  return typeof dated === "number" && Number.isInteger(dated) && dated >= 0
    ? { kind: "stored", dated }
    : { kind: "failed" };
};

/**
 * One window as a POST to the sync route, the same request the single-window
 * sync sends. `post` is `fetch` to `/api/<provider>/sync` in the browser and
 * the route handler itself in tests.
 */
export const syncWindowVia =
  (post: (init: RequestInit) => Promise<Response>) =>
  async (window: SyncDateWindow): Promise<WindowResult> => {
    const res = await post({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: window.startDate, endDate: window.endDate }),
    });
    const body: unknown = await res.json().catch(() => null);
    return readWindowResult(res.ok, body);
  };
