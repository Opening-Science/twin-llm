import { createAppReadingsRoutes } from "@/features/app-readings/app-readings";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { dataMode } from "@/infrastructure/data-mode";
import { isAppMode } from "@/infrastructure/env";
import { appendStandingReadings } from "@/infrastructure/standing-readings-store";
import { withUnlocked } from "@/infrastructure/vault-runtime";
import { append } from "@/packages/audit/append";

/** Apple Health readings from the paired iPhone, stored on the Mac (features/app-readings). */
export const dynamic = "force-dynamic";

const routes = createAppReadingsRoutes({
  appMode: isAppMode,
  dataMode,
  actorId: resolveActorId,
  userIdOf: async (actorId) => (await ensureAppUser(actorId)).id,
  write: appendStandingReadings,
  appendAudit: (input) => append(database(), input),
  logError: console.error,
});

export const POST = withUnlocked(routes.POST);
