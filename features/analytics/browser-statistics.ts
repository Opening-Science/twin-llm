import type { PostHog, PostHogConfig } from "posthog-js";

import type { BrowserAnalyticsConfig } from "@/infrastructure/public-env";

import { PRIVATE_POSTHOG_OPTIONS, scrubEvent } from "./analytics-privacy";

/**
 * Starts and silences the browser's statistics client with the person's
 * "Usage statistics" switch.
 *
 * Off from the start means the client is never started, so nothing is asked of
 * the statistics service. Switched off while a page is open, every event is
 * dropped before it is sent and the client's own five-minute refresh stops.
 * Nothing is kept in the browser about the choice; the server's answer decides.
 */

export type StatisticsClient = Readonly<{
  __loaded: boolean;
  init: (key: string, options: Partial<PostHogConfig>) => unknown;
  set_config: PostHog["set_config"];
}>;

export const createBrowserStatistics = (
  client: StatisticsClient,
  config: BrowserAnalyticsConfig,
): Readonly<{ follow: (allowed: boolean) => void }> => {
  const state = { allowed: false };
  return {
    follow: (allowed) => {
      state.allowed = allowed;
      if (client.__loaded) {
        client.set_config({ advanced_disable_flags: !allowed });
        return;
      }
      if (!allowed) return;
      client.init(config.key, {
        ...PRIVATE_POSTHOG_OPTIONS,
        api_host: config.host,
        before_send: (event) => (state.allowed ? scrubEvent(event) : null),
      });
    },
  };
};
