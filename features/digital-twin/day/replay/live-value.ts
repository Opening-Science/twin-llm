import { useSyncExternalStore } from "react";

/**
 * A value that changes on every replay seek, read inside a 3D canvas without
 * re-rendering the canvas: a new prop on a Canvas rebuilds its bridge of every
 * React context above it, and the scene under it.
 */
export type LiveValue<T> = Readonly<{
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
}>;

export function createLiveValue<T>(initial: T): LiveValue<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** `select` must return a primitive or a reference kept in the value. */
export function useLiveValue<T, S>(live: LiveValue<T>, select: (value: T) => S): S {
  const read = () => select(live.get());
  return useSyncExternalStore(live.subscribe, read, read);
}
