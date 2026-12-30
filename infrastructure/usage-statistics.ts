import "server-only";

import { unstable_rethrow } from "next/navigation";

import { resolveActorId } from "./auth-actor";
import { findAppUserId } from "./current-user";
import { featureAllowed } from "./feature-switch-store";

/**
 * Whether usage statistics may be sent for a person: their "Usage statistics"
 * feature switch, after the server's own limits. Asked before every event the
 * server sends and before the browser's statistics client starts. A question
 * that cannot be answered counts as off, so a failed read never sends.
 */

export type UsageStatisticsPorts = Readonly<{
  findUserId: (clerkId: string) => Promise<string | null>;
  allowed: (userId: string | null) => Promise<boolean>;
  logError: (message: string, errorName: string) => void;
}>;

const LIVE: UsageStatisticsPorts = {
  findUserId: findAppUserId,
  allowed: (userId) => featureAllowed(userId, "usage-statistics"),
  logError: (message, errorName) => console.error(message, errorName),
};

const offAfter =
  (logError: UsageStatisticsPorts["logError"]) =>
  (error: unknown): false => {
    // Next's own signals (a redirect, a request-time bail-out) are not failures.
    unstable_rethrow(error);
    logError(
      "[analytics] could not read the usage statistics switch; nothing is sent",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  };

/** The switch of the person an event is about. */
export const usageStatisticsAllowed = async (
  clerkId: string | null,
  ports: UsageStatisticsPorts = LIVE,
): Promise<boolean> => {
  try {
    return await ports.allowed(clerkId === null ? null : await ports.findUserId(clerkId));
  } catch (error) {
    return offAfter(ports.logError)(error);
  }
};

/** The switch of whoever is asking for this page; a visitor gets the default. */
export const viewerAllowsUsageStatistics = async (
  resolveActor: () => Promise<string | null> = resolveActorId,
  ports: UsageStatisticsPorts = LIVE,
): Promise<boolean> => {
  try {
    return await usageStatisticsAllowed(await resolveActor(), ports);
  } catch (error) {
    return offAfter(ports.logError)(error);
  }
};
