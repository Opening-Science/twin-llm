import "server-only";

import { checkAuthOffRequest } from "@/infrastructure/auth-off-request-guard";
import { isSpeechLanguage, type SpeechLanguage } from "@/infrastructure/speech/contract";
import {
  type SpeakResult,
  type SpeechConfig,
  type TranscribeResult,
} from "@/infrastructure/speech/sidecar-client";
import {
  SPEECH_SAMPLE_RATE,
  speechWavProblem,
  wavInfo,
} from "@/infrastructure/speech/wav";
import { voiceFailure } from "@/features/voice/voice-handlers";

import { answerText, type KioskAnswerSource, kioskAnswerKeySchema } from "./kiosk-answer";
import {
  createMinuteLimit,
  KIOSK_ANSWERS_PER_MINUTE,
  KIOSK_BUSY,
  KIOSK_CLIP_SECONDS,
  KIOSK_CLIPS_PER_MINUTE,
  KIOSK_NOT_LOCAL,
  type MinuteLimit,
} from "./kiosk-speech-limits";

export { KIOSK_ANSWERS_PER_MINUTE, KIOSK_CLIP_SECONDS, KIOSK_CLIPS_PER_MINUTE };

/**
 * The kiosk's own speech routes (docs/kiosk.md, "Voice without sign-in"):
 * `POST /api/kiosk/voice/transcribe` and `POST /api/kiosk/voice/speak`, for the
 * kiosk page, which has no signed-in person. They exist so the ordinary voice
 * routes, and everyone's sign-in, stay exactly as they are.
 *
 * - Off unless the machine sets KIOSK_VOICE=true; off, both answer not found.
 * - Only requests from this machine (loopback host, no forwarding, same-origin
 *   browser requests), the checks the auth-off server already makes. A sender
 *   chooses the Host header, so the routes also stay off while the server can
 *   be reached on any network address (`kiosk-loopback-check.ts`).
 * - A clip must arrive within 5 seconds; a stalled upload is dropped, so it
 *   cannot keep the kiosk busy.
 * - Speak takes the key of one of the kiosk's fixed answers, never text. The
 *   sentence is built here from the synthetic day, so nobody at the machine
 *   can make the kiosk say words of their own.
 * - A clip is at most 8 seconds of 16 kHz mono; one is transcribed at a time.
 * - For the whole machine, at most 12 clips and 30 answers a minute; past that,
 *   "busy" until the minute is up, and the kiosk falls back to touch.
 * - The audio and the text pass through to the loopback speech service and
 *   are never stored or logged.
 */

const HEADER_BYTES = 44;
/** 8 s of 16-bit mono at 16 kHz, plus a header and a little room for extra chunks. */
export const KIOSK_CLIP_BYTES =
  HEADER_BYTES + SPEECH_SAMPLE_RATE * 2 * KIOSK_CLIP_SECONDS + 512;

export type KioskSpeechDeps = Readonly<{
  /** KIOSK_VOICE=true on this machine. */
  on: () => boolean;
  /** The server listens on 127.0.0.1 only (`kiosk-loopback-check.ts`). */
  onlyLoopback: () => Promise<boolean>;
  /** How long a clip may take to arrive; a stalled upload is dropped after this. */
  clipReadMs?: number;
  config: () => SpeechConfig;
  /** Whether the speech service answers. */
  healthy: (config: SpeechConfig) => Promise<boolean>;
  /** The kiosk's synthetic day: the same readings and night the page shows. */
  source: () => Pick<KioskAnswerSource, "readings" | "night">;
  transcribe: (
    config: SpeechConfig,
    wav: Uint8Array,
    language: SpeechLanguage,
  ) => Promise<TranscribeResult>;
  speak: (
    config: SpeechConfig,
    request: Readonly<{ text: string; language: SpeechLanguage }>,
  ) => Promise<SpeakResult>;
  now?: () => number;
}>;

const NO_STORE = { "cache-control": "no-store" } as const;

const notFound = (): Response =>
  new Response("Not found", { status: 404, headers: NO_STORE });

const refused = (): Response =>
  new Response("The kiosk's voice only answers this machine.", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", ...NO_STORE },
  });

const notLocal = (): Response =>
  Response.json(
    { code: "KIOSK_NOT_LOCAL", error: KIOSK_NOT_LOCAL },
    { status: 503, headers: NO_STORE },
  );

export const CLIP_READ_MS = 5_000;

const busy = (): Response =>
  Response.json(
    { code: "KIOSK_BUSY", error: KIOSK_BUSY },
    { status: 429, headers: NO_STORE },
  );

const badRequest = (error: string): Response =>
  Response.json({ error }, { status: 400, headers: NO_STORE });

/**
 * The body, or null once it passes `max` bytes or takes longer than `ms` to
 * arrive; a chunked body is counted as it comes, and a stalled one is dropped.
 */
const readCapped = async (
  request: Request,
  max: number,
  ms: number = CLIP_READ_MS,
): Promise<Uint8Array | null> => {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), ms);
  });
  try {
    for (;;) {
      const next = await Promise.race([reader.read(), late]);
      if (next === "late") {
        await reader.cancel().catch(() => {});
        return null;
      }
      const { done, value } = next;
      if (done) break;
      bytes += value.byteLength;
      if (bytes > max) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
  } finally {
    clearTimeout(timer);
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const part of parts) {
    body.set(part, offset);
    offset += part.byteLength;
  }
  return body;
};

export const createKioskSpeechHandlers = (
  deps: KioskSpeechDeps,
  limits: Readonly<{ clips: MinuteLimit; answers: MinuteLimit }> = {
    clips: createMinuteLimit(KIOSK_CLIPS_PER_MINUTE, deps.now),
    answers: createMinuteLimit(KIOSK_ANSWERS_PER_MINUTE, deps.now),
  },
) => {
  // One clip at a time on the speech service, for the whole machine.
  let transcribing = false;

  const gate = async (request: Request): Promise<Response | null> => {
    if (!deps.on()) return notFound();
    if (checkAuthOffRequest(request) !== null) return refused();
    if (!(await deps.onlyLoopback())) return notLocal();
    return null;
  };

  /** Whether the kiosk page should draw its microphone: both routes would answer. */
  const ready = async (): Promise<boolean> =>
    deps.on() && (await deps.onlyLoopback()) && (await deps.healthy(deps.config()));

  const transcribe = async (request: Request): Promise<Response> => {
    const stop = await gate(request);
    if (stop) return stop;
    const language = new URL(request.url).searchParams.get("language");
    if (!isSpeechLanguage(language)) return voiceFailure("SPEECH_BAD_AUDIO");
    if (transcribing || !limits.clips.take()) return busy();
    transcribing = true;
    try {
      const wav = await readCapped(request, KIOSK_CLIP_BYTES, deps.clipReadMs);
      if (wav === null) return voiceFailure("SPEECH_BAD_AUDIO");
      const info = wavInfo(wav);
      if (
        speechWavProblem(wav) !== null ||
        info === null ||
        info.durationMs > KIOSK_CLIP_SECONDS * 1000
      ) {
        return voiceFailure("SPEECH_BAD_AUDIO");
      }
      const result = await deps.transcribe(deps.config(), wav, language);
      if (!result.ok) return voiceFailure(result.code);
      return Response.json(
        { text: result.text, language: result.language },
        { headers: NO_STORE },
      );
    } finally {
      transcribing = false;
    }
  };

  const speak = async (request: Request): Promise<Response> => {
    const stop = await gate(request);
    if (stop) return stop;
    const body = await readCapped(request, 1024);
    if (body === null) return badRequest("That is not one of the kiosk's answers.");
    const json = (() => {
      try {
        return JSON.parse(new TextDecoder().decode(body)) as unknown;
      } catch {
        return null;
      }
    })();
    const record =
      typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
    const language = record.language;
    const key = kioskAnswerKeySchema.safeParse(record.answer);
    if (!isSpeechLanguage(language) || !key.success) {
      return badRequest("That is not one of the kiosk's answers.");
    }
    const text = answerText(key.data, language, deps.source());
    if (text === null) return badRequest("That is not one of the kiosk's answers.");
    if (!limits.answers.take()) return busy();
    const result = await deps.speak(deps.config(), { text, language });
    if (!result.ok) return voiceFailure(result.code);
    return new Response(result.wav.slice(), {
      headers: { "content-type": "audio/wav", ...NO_STORE },
    });
  };

  return { ready, transcribe, speak };
};
