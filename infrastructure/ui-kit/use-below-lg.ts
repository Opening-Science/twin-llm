"use client";

import { useSyncExternalStore } from "react";

import { BELOW_DESKTOP } from "./screens";

/**
 * Whether the screen is narrower than the lg breakpoint (64rem), where the
 * phone layouts apply. Only for what CSS cannot switch, such as a
 * placeholder or a textarea's rows. False until the browser has said, so the
 * server render and hydration agree.
 */

const NARROW = BELOW_DESKTOP;

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export const useBelowLg = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
