"use client";

import posthog from "posthog-js";
import { PostHogProvider as PostHogReactProvider } from "posthog-js/react";
import { type ReactNode, useEffect } from "react";

import { browserAnalyticsConfig } from "@/infrastructure/public-env";

import { createBrowserStatistics } from "./browser-statistics";

/**
 * Browser analytics, off unless the deployment opts in (see
 * `browserAnalyticsConfig`) and the person's "Usage statistics" switch is on
 * (`allowed`, read on the server by the root layout). When on, the client starts after hydration with
 * the restricted options in `./analytics-privacy` and talks to the PostHog
 * host directly, so no app cookie is ever forwarded with an event.
 *
 * It does not identify the Clerk user: auth-off mode has no ClerkProvider.
 */
const config = browserAnalyticsConfig();
const statistics = config === null ? null : createBrowserStatistics(posthog, config);

export const PostHogProvider = ({
  allowed,
  children,
}: Readonly<{ allowed: boolean; children: ReactNode }>) => {
  useEffect(() => {
    statistics?.follow(allowed);
  }, [allowed]);

  if (config === null) return children;
  return <PostHogReactProvider client={posthog}>{children}</PostHogReactProvider>;
};
