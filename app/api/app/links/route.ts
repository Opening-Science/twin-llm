import {
  createAppLinksRoutes,
  type LinkedSource,
  type MovedLink,
} from "@/features/app-links/app-links";
import { persistGoogleHealthTokens } from "@/features/google-health/connection";
import { persistOuraTokens } from "@/features/oura/connection";
import { persistWhoopTokens } from "@/features/whoop/connection";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { ensureAppUser } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";
import { googleHealthEnv, isAppMode, ouraEnv, whoopEnv } from "@/infrastructure/env";
import { withUnlocked } from "@/infrastructure/vault-runtime";
import { append } from "@/packages/audit/append";

/** Links made on the paired iPhone, stored on the Mac (features/app-links). */
export const dynamic = "force-dynamic";

const linked = async (userId: string): Promise<readonly LinkedSource[]> => {
  const select = { select: { linkedAt: true }, where: { userId } } as const;
  const [oura, whoop, google] = await Promise.all([
    database().ouraConnection.findUnique(select),
    database().whoopConnection.findUnique(select),
    database().googleHealthConnection.findUnique(select),
  ]);
  return [
    ...(oura ? [{ source: "oura" as const, linkedAt: oura.linkedAt }] : []),
    ...(whoop ? [{ source: "whoop" as const, linkedAt: whoop.linkedAt }] : []),
    ...(google ? [{ source: "google-health" as const, linkedAt: google.linkedAt }] : []),
  ];
};

/** Seconds left on the access token; an expired one is refreshed on the first sync. */
const secondsLeft = (expiresAt: Date): number =>
  Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));

const store = async (userId: string, link: MovedLink): Promise<void> => {
  switch (link.source) {
    case "oura":
      return persistOuraTokens({
        userId,
        accessToken: link.accessToken,
        refreshToken: link.refreshToken,
        expiresIn: secondsLeft(link.expiresAt),
        subjectKey: userId,
      });
    case "whoop":
      return persistWhoopTokens({
        userId,
        tokens: {
          access_token: link.accessToken,
          refresh_token: link.refreshToken,
          expires_in: secondsLeft(link.expiresAt),
          token_type: "bearer",
          scope: link.scopes.join(" "),
        },
      });
    case "google-health":
      return persistGoogleHealthTokens({
        userId,
        tokens: {
          access_token: link.accessToken,
          refresh_token: link.refreshToken,
          expiry_date: link.expiresAt.getTime(),
        },
        subjectKey: userId,
      });
  }
};

const routes = createAppLinksRoutes({
  appMode: isAppMode,
  actorId: resolveActorId,
  userIdOf: async (actorId) => (await ensureAppUser(actorId)).id,
  linked,
  configured: (source) =>
    (source === "oura"
      ? ouraEnv()
      : source === "whoop"
        ? whoopEnv()
        : googleHealthEnv()) !== null,
  store,
  appendAudit: (input) => append(database(), input),
  logError: console.error,
});

export const GET = withUnlocked(routes.GET);
export const POST = withUnlocked(routes.POST);
