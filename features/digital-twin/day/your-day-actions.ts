"use server";

import { cookies } from "next/headers";

import { findAppUserId } from "@/infrastructure/current-user";
import { dataMode } from "@/infrastructure/data-mode";
import {
  vaultDecisionForPage,
  vaultRefusalForAction,
} from "@/infrastructure/vault-runtime";
import { isCalendarDay } from "@/packages/query-tools/replay/local-time";

import { YOUR_DAY_COPY } from "../twin-page-copy";
import { readPersonalReplay } from "./data/your-day-personal";
import { type YourDayDemo, yourDayReplayFixtures } from "./data/your-day-replay-demo";
import { YOUR_DAY_ZONE_COOKIE, zoneFromCookie } from "./your-day-zone";

const COPY = YOUR_DAY_COPY.personal;

export type ReplayDayResult =
  | Readonly<{ ok: true; replay: YourDayDemo | null }>
  | Readonly<{ ok: false; message: string }>;

/**
 * One day's replay, fetched as a range's replay reaches it, so a range never
 * reads every day's readings up front. The demo returns its own day, or null
 * for a day it has none. The person's own day goes through the same gate,
 * zone cookie and audited reader as the page; only a calendar date comes
 * from the browser.
 */
export const loadReplayDay = async (day: string): Promise<ReplayDayResult> => {
  const locked = await vaultRefusalForAction();
  if (locked) return { ok: false, message: locked };
  if (typeof day !== "string" || !isCalendarDay(day)) {
    return { ok: false, message: COPY.invalidQuery };
  }
  if (dataMode() !== "personal") {
    return { ok: true, replay: yourDayReplayFixtures([day])[0] ?? null };
  }
  const gate = await vaultDecisionForPage();
  if (!gate.ok || !gate.actorId || !gate.keys) return { ok: false, message: COPY.unlock };
  const userId = await findAppUserId(gate.actorId);
  if (!userId) return { ok: false, message: COPY.noAccount };
  const timeZone = zoneFromCookie((await cookies()).get(YOUR_DAY_ZONE_COOKIE)?.value);
  if (timeZone === null) return { ok: false, message: COPY.loadFailed };
  try {
    return {
      ok: true,
      replay: await readPersonalReplay(gate.actorId, userId, day, timeZone),
    };
  } catch (error) {
    console.error(
      "[digital-twin] personal replay day read failed",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, message: COPY.loadFailed };
  }
};
