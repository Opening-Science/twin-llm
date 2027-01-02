import "server-only";

import { voiceEnv } from "@/infrastructure/env";
import {
  speakText,
  speechHealth,
  transcribeSpeech,
} from "@/infrastructure/speech/sidecar-client";
import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { servesOnlyLoopback } from "./kiosk-loopback-check";
import { createKioskSpeechHandlers } from "./kiosk-speech-handlers";

/**
 * The kiosk speech routes with this machine's settings, read per request so a
 * build fixes none of them. The day is the kiosk page's own synthetic one.
 */
export const kioskSpeechHandlers = createKioskSpeechHandlers({
  on: () => voiceEnv().kioskVoice,
  onlyLoopback: servesOnlyLoopback,
  config: () => {
    const env = voiceEnv();
    return {
      baseUrl: env.sidecarUrl,
      timeoutMs: env.timeoutMs,
      logError: (message) => console.error(message),
    };
  },
  healthy: async (config) => (await speechHealth(config)) !== null,
  source: () => ({ readings: mockDayReadings("blood"), night: mockNight() }),
  transcribe: transcribeSpeech,
  speak: speakText,
});
