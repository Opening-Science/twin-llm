import { afterEach, describe, expect, test } from "bun:test";

import { SPEECH_FAILURE_MESSAGES } from "@/infrastructure/speech/contract";
import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { answerText, kioskAnswerKeySchema, kioskReply } from "./kiosk-answer";
import {
  kioskAnswerSound,
  playKioskAnswer,
  transcribeOnKiosk,
} from "./kiosk-speech-client";
import {
  KIOSK_BUSY,
  KIOSK_CLIP_SECONDS,
  KIOSK_HOLD_MS,
  KIOSK_NOT_LOCAL,
} from "./kiosk-speech-limits";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Sent = Readonly<{ url: string; init: RequestInit }>;

/** Answers every request with `answer`, and keeps what was sent. */
const answering = (answer: (init: RequestInit) => Response | Promise<Response>) => {
  const sent: Sent[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    sent.push({ url, init });
    return answer(init);
  }) as unknown as typeof fetch;
  return sent;
};

const never = () => new AbortController().signal;

describe("the kiosk's speech requests", () => {
  test("a recording goes to the kiosk's own route and comes back as text", async () => {
    const sent = answering(() =>
      Response.json({ text: "Zeig mir die Leber", language: "de" }),
    );
    expect(await transcribeOnKiosk(new Uint8Array([1, 2]), "de")).toEqual({
      ok: true,
      heard: { text: "Zeig mir die Leber", language: "de" },
    });
    expect(sent.map(({ url }) => url)).toEqual([
      "/api/kiosk/voice/transcribe?language=de",
    ]);
  });

  test("a refusal is one plain sentence, never the server's own text", async () => {
    const said = async (status: number, body: unknown) => {
      answering(() => Response.json(body, { status }));
      const outcome = await transcribeOnKiosk(new Uint8Array([1]), "en");
      return outcome.ok ? null : outcome.message;
    };
    expect(await said(429, { code: "KIOSK_BUSY" })).toBe(KIOSK_BUSY);
    expect(await said(503, { code: "KIOSK_NOT_LOCAL" })).toBe(KIOSK_NOT_LOCAL);
    expect(await said(422, { code: "SPEECH_NOTHING_HEARD" })).toBe(
      SPEECH_FAILURE_MESSAGES.SPEECH_NOTHING_HEARD,
    );
    for (const body of [{ code: "toString" }, { error: "ECONNRESET" }, null]) {
      expect(await said(500, body)).toBe(SPEECH_FAILURE_MESSAGES.SPEECH_FAILED);
    }
  });

  test("an answer is asked for by its key, never its sentence", async () => {
    const sent = answering(() => new Response(new Uint8Array([1, 2, 3])));
    const sound = await kioskAnswerSound(
      { kind: "focus", focus: "liver" },
      "en",
      never(),
    );
    expect(sound?.size).toBe(3);
    expect(sent.map(({ url }) => url)).toEqual(["/api/kiosk/voice/speak"]);
    expect(JSON.parse(String(sent[0]?.init.body))).toEqual({
      language: "en",
      answer: { kind: "focus", focus: "liver" },
    });
  });

  test("no local voice, or one too slow, gives no sound", async () => {
    answering(() => Response.json({ code: "SPEECH_FAILED" }, { status: 502 }));
    expect(await kioskAnswerSound({ kind: "help" }, "en", never())).toBeNull();
    answering(
      (init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("late")));
        }),
    );
    expect(await kioskAnswerSound({ kind: "help" }, "en", never(), 10)).toBeNull();
  });

  test("the sentence on screen is the one the server speaks, at every beat", () => {
    const source = { readings: mockDayReadings("blood"), night: mockNight() };
    for (const beat of mockKioskDay("without_diabetes").beats) {
      for (const text of ["heart rate", "blood sugar", "sleep", "liver", "hello"]) {
        const reply = kioskReply(text, "en", { ...source, beatTime: beat.time });
        if (reply === null) throw new Error(`No reply to: ${text}`);
        const key = kioskAnswerKeySchema.parse(JSON.parse(JSON.stringify(reply.key)));
        expect(answerText(key, "en", source)).toBe(reply.text);
      }
    }
  });

  test("a hold ends a second before the longest clip the route takes", () => {
    expect(KIOSK_HOLD_MS).toBe((KIOSK_CLIP_SECONDS - 1) * 1000);
  });
});

describe("reading an answer aloud", () => {
  const sound = async () => new Blob(["sound"]);

  test("plays the local voice's sound, so the browser's voice stays quiet", async () => {
    const played: number[] = [];
    const read = await playKioskAnswer(
      sound,
      async (made) => void played.push(made.size),
      never(),
    );
    expect(read).toBe(true);
    expect(played).toEqual([5]);
  });

  test("leaves it to the browser's voice without a sound, or when it will not play", async () => {
    const refuse = async () => Promise.reject(new Error("NotAllowedError"));
    expect(await playKioskAnswer(async () => null, refuse, never())).toBe(false);
    expect(await playKioskAnswer(sound, refuse, never())).toBe(false);
  });

  test("stopped while the sound is made, nothing plays and nothing else reads", async () => {
    const stopped = new AbortController();
    const played: Blob[] = [];
    const read = await playKioskAnswer(
      async () => {
        stopped.abort();
        return null;
      },
      async (made) => void played.push(made),
      stopped.signal,
    );
    expect(read).toBe(true);
    expect(played).toEqual([]);
  });
});
