import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { PostHogProvider } from "@/features/analytics/posthog-provider";
import { htmlLang } from "@/infrastructure/locale/locale";
import { LocaleProvider } from "@/infrastructure/locale/locale-provider";
import { serverLocale } from "@/infrastructure/locale/server-locale";
import { ThemeProvider } from "@/features/theme/theme-provider";
import { launchCookieRefused } from "@/infrastructure/launch-gate";
import { isClerkEnabled } from "@/infrastructure/public-env";

import "./globals.css";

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
  // Without the Mac app's launch cookie, nothing of the app is drawn (docs/mac-app.md).
  if (await launchCookieRefused()) {
    return (
      <html lang="en">
        <body />
      </html>
    );
  }
  const locale = await serverLocale();
  return (
    // The theme script sets the class on <html> before React hydrates.
    <html lang={htmlLang(locale)} suppressHydrationWarning className="h-full">
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <LocaleProvider locale={locale}>
            <WithAuth>
              <PostHogProvider>{children}</PostHogProvider>
            </WithAuth>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
