import { claimGenerator } from "@/infrastructure/activity/activity-publish";
import { syntheaRoutes } from "@/features/synthea/synthea-jobs";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { isAppMode } from "@/infrastructure/env";

/** Starts a Synthea run (features/synthea/synthea-routes.ts). */
export const dynamic = "force-dynamic";

/**
 * A started run is claimed for whoever asked, so their activity tray shows
 * it (docs/activity.md). The page is open to anyone: a run started by
 * nobody signed in is claimed for nobody and shows in no tray.
 */
export const POST = async (request: Request): Promise<Response> => {
  // The Mac app's server runs no Java (docs/mac-app.md); the proxy refuses first.
  if (isAppMode()) return new Response("Not found.", { status: 404 });
  const response = await syntheaRoutes.createJob(request);
  if (response.status !== 202) return response;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { job?: { id?: unknown } } | null;
  const jobId = body?.job?.id;
  if (typeof jobId === "string") {
    claimGenerator(jobId, await resolveActorId().catch(() => null));
  }
  return response;
};
