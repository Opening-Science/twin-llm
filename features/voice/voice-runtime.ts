import "server-only";

import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { voiceEnv } from "@/infrastructure/env";
import { featureAllowedOnceRead } from "@/infrastructure/feature-switch-store";

import { createVoiceHandlers } from "./voice-handlers";

/**
 * The voice routes' handlers with the server's settings. The settings are
 * read per request, so `next build` needs none of them. The "Voice" feature
 * switch is asked first; one that cannot be read counts as off, because a
 * recording is the person's own speech.
 */
export const voiceHandlers = createVoiceHandlers({
  resolveActorId,
  switchedOff: async (actor) =>
    !(await featureAllowedOnceRead(await findAppUserId(actor), "voice")),
  config: () => {
    const env = voiceEnv();
    return {
      baseUrl: env.sidecarUrl,
      timeoutMs: env.timeoutMs,
      logError: (message) => console.error(message),
    };
  },
});
