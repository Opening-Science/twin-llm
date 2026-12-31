import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { PostHogProvider } from "@/features/analytics/posthog-provider";
import { htmlLang } from "@/infrastructure/locale/locale";
import { LocaleProvider } from "@/infrastructure/locale/locale-provider";
import { serverLocale } from "@/infrastructure/locale/server-locale";
import { ThemeProvider } from "@/features/theme/theme-provider";
import { browserAnalyticsConfig, isClerkEnabled } from "@/infrastructure/public-env";
import { viewerAllowsUsageStatistics } from "@/infrastructure/usage-statistics";

import "./globals.css";

/**
 * Next's own viewport, plus: an on-screen keyboard shrinks the page rather
 * than covering it, so the prompt bar at the bottom stays above the keyboard
 * where the browser supports it (docs/phone-view.md).
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "TwinLLM",
  description:
    "Research software: ask a question with optional wearable context and compare open models side by side, with each answer's reasoning and evidence.",
};

/** Clerk wraps the app only when it is configured; local runs have no sign-in. */
const WithAuth = ({ children }: Readonly<{ children: ReactNode }>) =>
  isClerkEnabled() ? <ClerkProvider>{children}</ClerkProvider> : children;

export default async function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const locale = await serverLocale();
  // Asked only where the server is set up for browser statistics at all.
  const statisticsAllowed =
    browserAnalyticsConfig() !== null && (await viewerAllowsUsageStatistics());
  return (
    // The theme script sets the class on <html> before React hydrates.
    <html lang={htmlLang(locale)} suppressHydrationWarning className="h-full">
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <LocaleProvider locale={locale}>
            <WithAuth>
              <PostHogProvider allowed={statisticsAllowed}>{children}</PostHogProvider>
            </WithAuth>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
