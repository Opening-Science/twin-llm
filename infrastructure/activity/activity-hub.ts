import { processSingleton } from "@/infrastructure/process-singleton";

import { type Activity, isFresh, ordered, upsert } from "./activity-model";

/**
 * The jobs of this server process, per owner (docs/activity.md). An owner is
 * the actor id of the person a job belongs to; `null` marks a job any
 * signed-in viewer of the shell may see, as the Lab page already shows it
 * (the command-line runs, which have no owner). Nothing is stored: a restart
 * starts from an empty list, like the jobs themselves.
 *
 * Listeners hear every change; the events route sends a viewer the ones
 * they may see. A watcher (the Lab's file scan) is started when the first
 * listener arrives and stopped when the last one leaves, so a source that
 * has to look for work only looks while someone is watching.
 */

export type Owner = string | null;

export type ActivityListener = (owner: Owner, activity: Activity) => void;

export type ActivityHub = Readonly<{
  publish: (owner: Owner, activity: Activity) => void;
  /** What one viewer may see: their own jobs and the ownerless ones, running first. */
  listFor: (actorId: string) => readonly Activity[];
  subscribe: (listener: ActivityListener) => () => void;
  /** Adds a watcher once, by name; the start function returns its stop. */
  addWatcher: (name: string, start: () => () => void) => void;
}>;

/** Whether a viewer may see a job of this owner. */
export const visibleTo = (owner: Owner, actorId: string): boolean =>
  owner === null || owner === actorId;

export const createActivityHub = (deps: Readonly<{ now: () => number }>): ActivityHub => {
  const lists = new Map<Owner, readonly Activity[]>();
  const listeners = new Set<ActivityListener>();
  const watchers = new Map<string, () => () => void>();
  /** The stop function of each watcher running now. */
  const running = new Map<string, () => void>();

  const startWatchers = (): void => {
    watchers.forEach((start, name) => {
      if (!running.has(name)) running.set(name, start());
    });
  };

  const publish = (owner: Owner, activity: Activity): void => {
    lists.set(owner, upsert(lists.get(owner) ?? [], activity, deps.now()));
    listeners.forEach((listener) => {
      try {
        listener(owner, activity);
      } catch {
        // One broken listener must not stop the others hearing it.
      }
    });
  };

  const listFor = (actorId: string): readonly Activity[] =>
    ordered(
      [...lists.entries()]
        .filter(([owner]) => visibleTo(owner, actorId))
        .flatMap(([, list]) => list.filter((one) => isFresh(one, deps.now()))),
    );

  const subscribe = (listener: ActivityListener): (() => void) => {
    listeners.add(listener);
    startWatchers();
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      running.forEach((stop) => stop());
      running.clear();
    };
  };

  const addWatcher = (name: string, start: () => () => void): void => {
    if (watchers.has(name)) return;
    watchers.set(name, start);
    if (listeners.size > 0) startWatchers();
  };

  return { publish, listFor, subscribe, addWatcher };
};

/** The hub of this server process. */
export const activityHub = processSingleton("twinllm.activity.hub", () =>
  createActivityHub({ now: Date.now }),
);
