import { describe, expect, test } from "bun:test";
import type { CaptureResult } from "posthog-js";

import { PRIVATE_POSTHOG_OPTIONS, scrubEvent, scrubThreadIds } from "./analytics-privacy";

describe("PRIVATE_POSTHOG_OPTIONS", () => {
  test("turns off every capture that can read page content", () => {
    expect(PRIVATE_POSTHOG_OPTIONS).toMatchObject({
      autocapture: false,
      disable_session_recording: true,
      enable_heatmaps: false,
      capture_exceptions: false,
      capture_dead_clicks: false,
      rageclick: false,
      mask_all_text: true,
      mask_all_element_attributes: true,
      persistence: "memory",
    });
  });

  test("never asks for feature flags, whose request skips before_send", () => {
    expect(PRIVATE_POSTHOG_OPTIONS.advanced_disable_flags).toBe(true);
  });
});

describe("scrubEvent", () => {
  test("removes thread ids from addresses and leaves the rest of them", () => {
    const event = {
      uuid: "e1",
      event: "$pageview",
      properties: {
        $current_url: "http://localhost:3000/t/cmabc123?x=1",
        $pathname: "/t/cmabc123",
        $referrer: "http://localhost:3000/t/cmzzz999/",
      },
    } as unknown as CaptureResult;

    const scrubbed = scrubEvent(event);
    expect(scrubbed?.properties).toEqual({
      $current_url: "http://localhost:3000/t/:id?x=1",
      $pathname: "/t/:id",
      $referrer: "http://localhost:3000/t/:id/",
    });
    expect(event.properties.$pathname).toBe("/t/cmabc123");
  });

  test("no thread id is left under any name, at any depth", () => {
    const at = new Date("2026-12-30T09:00:00Z");
    const event = {
      uuid: "e2",
      event: "$pageview",
      timestamp: at,
      properties: {
        $session_entry_url: "http://localhost:3000/t/cmabc123",
        $session_entry_pathname: "/t/cmabc123",
        $prev_pageview_pathname: "/t/cmabc123",
        a_name_of_tomorrow: [{ deep: "/t/cmabc123#end" }],
        sign_in: "/sign-in?redirect_url=http%3A%2F%2Flocalhost%2Ft%2Fcmabc123%3Fx&y=1",
        $screen_width: 1440,
        when: at,
        nothing: null,
      },
      $set: { $current_url: "http://localhost:3000/t/cmabc123" },
      $set_once: { $initial_current_url: "http://localhost:3000/t/cmabc123" },
    } as unknown as CaptureResult;

    const scrubbed = scrubEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain("cmabc123");
    expect(scrubbed?.properties).toMatchObject({
      $session_entry_pathname: "/t/:id",
      a_name_of_tomorrow: [{ deep: "/t/:id#end" }],
      sign_in: "/sign-in?redirect_url=http%3A%2F%2Flocalhost%2Ft%2F:id%3Fx&y=1",
      $screen_width: 1440,
      when: at,
      nothing: null,
    });
    expect(scrubbed?.$set_once).toEqual({
      $initial_current_url: "http://localhost:3000/t/:id",
    });
    expect(scrubbed?.timestamp).toBe(at);
  });

  test("passes a dropped event through as null", () => {
    expect(scrubEvent(null)).toBeNull();
  });

  test("scrubThreadIds leaves other paths alone", () => {
    expect(scrubThreadIds("/customize/connectors")).toBe("/customize/connectors");
  });
});
