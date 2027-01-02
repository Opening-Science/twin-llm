import { z } from "zod";

import {
  SPEECH_FAILURE_MESSAGES,
  SPEECH_LANGUAGES,
  type SpeechLanguage,
} from "@/infrastructure/speech/contract";

import type { KioskAnswerKey } from "./kiosk-answer";
import { KIOSK_BUSY, KIOSK_NOT_LOCAL } from "./kiosk-speech-limits";

/**
 * The kiosk screen's side of its own speech routes (docs/kiosk.md, "Voice
 * without sign-in"): a recording to text, and the key of a fixed answer to
 * sound. Never the ordinary voice routes, which need a signed-in person.
 */

const heardSchema = z.object({
  text: z.string().min(1),
  language: z.enum(SPEECH_LANGUAGES),
});

export type KioskHeard = z.infer<typeof heardSchema>;

export type KioskTranscribeOutcome =
  Readonly<{ ok: true; heard: KioskHeard }> | Readonly<{ ok: false; message: string }>;

const MESSAGES: Readonly<Record<string, string>> = {
  ...SPEECH_FAILURE_MESSAGES,
  KIOSK_BUSY,
  KIOSK_NOT_LOCAL,
};

const failureMessage = (body: unknown): string => {
  const code =
    typeof body === "object" && body !== null && "code" in body ? body.code : null;
  return (
    (typeof code === "string" && Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : null) ??
    SPEECH_FAILURE_MESSAGES.SPEECH_FAILED
  );
};

export const transcribeOnKiosk = async (
  wav: Uint8Array,
  language: SpeechLanguage,
): Promise<KioskTranscribeOutcome> => {
  try {
    const response = await fetch(`/api/kiosk/voice/transcribe?language=${language}`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: new Blob([wav.slice()], { type: "audio/wav" }),
    });
    const body: unknown = await response.json().catch(() => null);
    const heard = heardSchema.safeParse(body);
    if (response.ok && heard.success) return { ok: true, heard: heard.data };
    return { ok: false, message: failureMessage(body) };
  } catch {
    return { ok: false, message: failureMessage(null) };
  }
};

/** How long the screen waits for the local voice before the browser's own reads instead. */
export const KIOSK_VOICE_WAIT_MS = 5_000;

/**
 * One of the kiosk's fixed answers as sound, made by the voice on this
 * machine; null when it has none, is busy, down or too slow.
 */
export const kioskAnswerSound = async (
  answer: KioskAnswerKey,
  language: SpeechLanguage,
  signal: AbortSignal,
  waitMs: number = KIOSK_VOICE_WAIT_MS,
): Promise<Blob | null> => {
  try {
    const response = await fetch("/api/kiosk/voice/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ language, answer }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(waitMs)]),
    });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
};

/**
 * Plays the answer's sound. True once it was read to the end or stopped;
 * false when there was no sound or it would not play, so the browser's own
 * voice reads the answer instead.
 */
export const playKioskAnswer = async (
  sound: () => Promise<Blob | null>,
  play: (sound: Blob, signal: AbortSignal) => Promise<void>,
  signal: AbortSignal,
): Promise<boolean> => {
  const made = await sound();
  if (signal.aborted) return true;
  if (made === null) return false;
  try {
    await play(made, signal);
    return true;
  } catch {
    return signal.aborted;
  }
};
