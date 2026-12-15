"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { YOUR_DAY_COPY } from "../twin-page-copy";
import { TwinHeroDayPending } from "../twin-hero-stage";
import { yourDayZoneCookie } from "./your-day-zone";

/**
 * Stores the browser's zone in the Your Day cookie and asks the server page to
 * render again. With `fallback` (the server refused the stored zone) it stores
 * UTC, so a zone the server cannot read never loops.
 */
export function YourDayViewerZone({
  fallback = false,
}: Readonly<{ fallback?: boolean }>) {
  const router = useRouter();
  useEffect(() => {
    const zone = fallback ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone;
    document.cookie = yourDayZoneCookie(zone, window.location.protocol === "https:");
    router.refresh();
  }, [fallback, router]);
  return <TwinHeroDayPending>{YOUR_DAY_COPY.personal.findingZone}</TwinHeroDayPending>;
}
