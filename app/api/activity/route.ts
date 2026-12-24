import { activityHub } from "@/infrastructure/activity/activity-hub";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { vaultShellState } from "@/infrastructure/vault-runtime";

/**
 * `GET /api/activity` (docs/activity.md): the viewer's jobs now, running
 * first. Fixed words only. While the vault is locked it answers no jobs,
 * and reading it does not count as use of the vault.
 */
export const dynamic = "force-dynamic";

export const GET = async (): Promise<Response> => {
  const actorId = await resolveActorId().catch(() => null);
  if (actorId === null || !(await vaultShellState()).unlocked) {
    return Response.json({ jobs: [] }, { headers: { "cache-control": "no-store" } });
  }
  return Response.json(
    { jobs: activityHub().listFor(actorId) },
    { headers: { "cache-control": "no-store" } },
  );
};
