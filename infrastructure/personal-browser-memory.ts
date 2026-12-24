/**
 * Choices a person's data shaped, kept in this browser's localStorage, and
 * forgotten when the vault locks (by hand or when idle) or a wearable is
 * unlinked (#1019). A feature that stores such a choice names its key prefix
 * here, so the lock and Unlink flows need not know the feature.
 */
export const YOUR_DAY_CHARTS_PREFIX = "twinllm.your-day.charts.";
/** Named chart sets a person saved on Your Day (#944). */
export const YOUR_DAY_PANELS_PREFIX = "twinllm.your-day.panels.";

export const PERSONAL_MEMORY_PREFIXES: readonly string[] = [
  YOUR_DAY_CHARTS_PREFIX,
  YOUR_DAY_PANELS_PREFIX,
];

export type ForgettableStorage = Pick<Storage, "length" | "key" | "removeItem">;

/** Removes every key under a personal prefix; returns how many went. */
export const forgetPersonalMemory = (
  storage: ForgettableStorage | null,
  prefixes: readonly string[] = PERSONAL_MEMORY_PREFIXES,
): number => {
  if (!storage) return 0;
  try {
    const keys = Array.from({ length: storage.length }, (_, index) =>
      storage.key(index),
    ).filter(
      (key): key is string =>
        key !== null && prefixes.some((prefix) => key.startsWith(prefix)),
    );
    for (const key of keys) storage.removeItem(key);
    return keys.length;
  } catch {
    return 0;
  }
};

/** `window.localStorage` itself throws when site data is blocked. */
export const browserMemory = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** For the lock and Unlink flows: forget, and never fail the flow. */
export const forgetPersonalBrowserMemory = (): void => {
  forgetPersonalMemory(browserMemory());
};
