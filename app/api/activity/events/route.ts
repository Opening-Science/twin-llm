import { activityStream } from "@/features/activity/activity-stream";
import { watchLabActivity } from "@/features/lab/lab-activity";
import { activityHub } from "@/infrastructure/activity/activity-hub";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { isAppMode } from "@/infrastructure/env";
import { vaultOpenFor, vaultShellState } from "@/infrastructure/vault-runtime";

/**
 * `GET /api/activity/events` (docs/activity.md): the viewer's jobs as
 * Server-Sent Events, for the shell's tray and the Mac companion. The proxy
 * keeps it to this machine when sign-in is off, as every route.
 */
export const dynamic = "force-dynamic";

export const GET = async (request: Request): Promise<Response> => {
  const actorId = await resolveActorId().catch(() => null);
  if (actorId === null) return new Response(null, { status: 401 });
  const openAtStart = (await vaultShellState()).unlocked;
  // The Lab's runs are found by looking at their folders, only while a feed is
  // open. The Mac app's server has no Lab, so it never looks (docs/mac-app.md).
  if (!isAppMode()) activityHub().addWatcher("lab", watchLabActivity);
  return activityStream({
    hub: activityHub(),
    actorId,
    // The browser's session decides at the start; after that, whether the vault is still open.
    unlocked: () => openAtStart && vaultOpenFor(actorId),
    every: (fn, ms) => {
      const timer = setInterval(fn, ms);
      return () => clearInterval(timer);
    },
    signal: request.signal,
  });
};
