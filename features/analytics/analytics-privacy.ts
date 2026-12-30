import type { CaptureResult, PostHogConfig } from "posthog-js";

/**
 * What browser PostHog may record when a deployment turns it on.
 *
 * Pages in this app show health questions, answers and measurements, so the
 * client records pageviews and explicitly captured events only: no
 * autocapture, no session replay, no heatmaps, no exception capture, all text
 * and attributes masked, and nothing persisted in cookies or local storage.
 * Thread ids are removed from every event before it is sent. The app uses no
 * feature flags, and the request for them carries the first page's address past
 * `before_send`, so that request is never made.
 */
export const PRIVATE_POSTHOG_OPTIONS = {
  autocapture: false,
  capture_pageview: "history_change",
  capture_pageleave: false,
  disable_session_recording: true,
  enable_heatmaps: false,
  capture_exceptions: false,
  capture_dead_clicks: false,
  rageclick: false,
  mask_all_text: true,
  mask_all_element_attributes: true,
  disable_surveys: true,
  advanced_disable_flags: true,
  persistence: "memory",
  person_profiles: "identified_only",
} as const satisfies Partial<PostHogConfig>;

/** A thread's address, plain or inside another address (`redirect_url=%2Ft%2F<id>`). */
const THREAD_PATH = /\/t\/[^/?#]+/g;
const ENCODED_THREAD_PATH = /%2Ft%2F[^/?#&%]+/gi;

/** Replaces every `/t/<id>` path segment with `/t/:id`. */
export const scrubThreadIds = (value: string): string =>
  value.replace(THREAD_PATH, "/t/:id").replace(ENCODED_THREAD_PATH, "%2Ft%2F:id");

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/** Cleans every text in a value, however deep; dates and numbers stay as they are. */
const scrubDeep = (value: unknown): unknown => {
  if (typeof value === "string") return scrubThreadIds(value);
  if (Array.isArray(value)) return value.map(scrubDeep);
  return isPlainObject(value) ? scrubRecord(value) : value;
};

const scrubRecord = (record: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(record).map(([name, value]) => [name, scrubDeep(value)]),
  );

/**
 * `before_send` hook: drops thread ids from every text in an event. It keeps no
 * list of property names, because the client adds addresses under names of its
 * own (the session's first page, the previous page).
 */
export const scrubEvent = (event: CaptureResult | null): CaptureResult | null =>
  event === null
    ? null
    : {
        ...event,
        properties: scrubRecord(event.properties),
        ...(event.$set ? { $set: scrubRecord(event.$set) } : {}),
        ...(event.$set_once ? { $set_once: scrubRecord(event.$set_once) } : {}),
      };
