import { afterEach, describe, expect, test } from "bun:test";

import {
  type FakeSpeechSidecar,
  startFakeSpeechSidecar,
} from "@/infrastructure/speech/fake-speech-sidecar";
import { encodeWav, MAX_SPEECH_WAV_BYTES, wavInfo } from "@/infrastructure/speech/wav";

import { createVoiceHandlers } from "./voice-handlers";

const running: FakeSpeechSidecar[] = [];
afterEach(() => {
  running.splice(0).forEach((sidecar) => sidecar.stop());
});

const signedIn = () => Promise.resolve("user_synthetic_1");
const signedOut = () => Promise.resolve(null);

const handlersFor = async (
  options: Readonly<{
    baseUrl?: string | null;
    actor?: () => Promise<string | null>;
    switchedOff?: (actor: string) => Promise<boolean>;
    fake?: Parameters<typeof startFakeSpeechSidecar>[0];
  }> = {},
) => {
  const sidecar = await startFakeSpeechSidecar(options.fake);
  running.push(sidecar);
  const logged: string[] = [];
  const configured = { times: 0 };
  let clock = 1000;
  const handlers = createVoiceHandlers({
    resolveActorId: options.actor ?? signedIn,
    switchedOff: options.switchedOff ?? (() => Promise.resolve(false)),
    config: () => {
      configured.times += 1;
      return {
        baseUrl: options.baseUrl === undefined ? sidecar.baseUrl : options.baseUrl,
        timeoutMs: 2000,
        logError: (line) => logged.push(line),
      };
    },
    now: () => {
      clock += 40;
      return clock;
    },
  });
  return { handlers, sidecar, logged, configured };
};

const toSpeak = () =>
  new Request("http://localhost/api/voice/speak", {
    method: "POST",
    body: JSON.stringify({ text: "Hi.", language: "en" }),
  });

const recording = (
  language: string,
  body: Uint8Array = encodeWav(new Float32Array(16_000)),
) =>
  new Request(`http://localhost/api/voice/transcribe?language=${language}`, {
    method: "POST",
    body: body.slice(),
  });

describe("voice routes", () => {
  test("status says on with both languages when the sidecar answers", async () => {
    const { handlers } = await handlersFor();
    const response = await handlers.status();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      on: true,
      languages: ["en", "de"],
      speaks: true,
    });
  });

  test("status says the browser reads aloud when the sidecar only listens", async () => {
    const { handlers } = await handlersFor({ fake: { listenOnly: true } });
    expect(await (await handlers.status()).json()).toEqual({
      on: true,
      languages: ["en", "de"],
      speaks: false,
    });
  });

  test("status says off when voice is not set up", async () => {
    const { handlers } = await handlersFor({ baseUrl: null });
    expect(await (await handlers.status()).json()).toEqual({
      on: false,
      languages: [],
      speaks: false,
    });
  });

  test("a recording comes back as text with its timings", async () => {
    const { handlers, sidecar } = await handlersFor();
    const response = await handlers.transcribe(recording("de"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      text: "Zeig mir mein Herz.",
      language: "de",
      timings: { audioMs: 1000, sttMs: 12, totalMs: 40 },
    });
    expect(sidecar.received).toEqual([
      { kind: "transcribe", language: "de", audioMs: 1000 },
    ]);
  });

  test("signed out gets nothing and sends nothing", async () => {
    const { handlers, sidecar } = await handlersFor({ actor: signedOut });
    expect((await handlers.status()).status).toBe(401);
    expect((await handlers.transcribe(recording("en"))).status).toBe(401);
    expect(
      (
        await handlers.speak(
          new Request("http://localhost/api/voice/speak", {
            method: "POST",
            body: JSON.stringify({ text: "Hi.", language: "en" }),
          }),
        )
      ).status,
    ).toBe(401);
    expect(sidecar.received).toEqual([]);
  });

  test("switched off, nothing is read and the sidecar is never asked", async () => {
    const { handlers, sidecar, configured } = await handlersFor({
      switchedOff: () => Promise.resolve(true),
    });
    const status = await handlers.status();
    expect(status.headers.get("cache-control")).toBe("no-store");
    expect(await status.json()).toEqual({ on: false, languages: [], speaks: false });
    const spoken = recording("en");
    const heard = await handlers.transcribe(spoken);
    const text = toSpeak();
    const said = await handlers.speak(text);
    expect([heard.status, said.status]).toEqual([403, 403]);
    expect(await heard.json()).toEqual({
      code: "SPEECH_SWITCHED_OFF",
      error: "Voice is off. Check the Voice switch in Settings.",
    });
    expect([spoken.bodyUsed, text.bodyUsed]).toEqual([false, false]);
    expect(configured.times).toBe(0);
    expect(sidecar.received).toEqual([]);
  });

  test("a switch that cannot be read counts as off", async () => {
    const { handlers, sidecar, logged } = await handlersFor({
      switchedOff: () => Promise.reject(new TypeError("no database")),
    });
    expect(await (await handlers.status()).json()).toEqual({
      on: false,
      languages: [],
      speaks: false,
    });
    expect((await handlers.transcribe(recording("en"))).status).toBe(403);
    expect((await handlers.speak(toSpeak())).status).toBe(403);
    expect(sidecar.received).toEqual([]);
    expect(logged).toEqual(Array(3).fill("voice: could not read the switch TypeError"));
  });

  test("the switch is asked for the signed-in person, and not for a visitor", async () => {
    const asked: string[] = [];
    const switchedOff = (actor: string) => {
      asked.push(actor);
      return Promise.resolve(false);
    };
    const visitor = await handlersFor({ actor: signedOut, switchedOff });
    await visitor.handlers.status();
    expect(asked).toEqual([]);
    const person = await handlersFor({ switchedOff });
    await person.handlers.status();
    await person.handlers.transcribe(recording("en"));
    await person.handlers.speak(toSpeak());
    expect(asked).toEqual(Array(3).fill("user_synthetic_1"));
  });

  test("a language outside English and German is refused before the sidecar", async () => {
    const { handlers, sidecar } = await handlersFor();
    const response = await handlers.transcribe(recording("fr"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "SPEECH_BAD_AUDIO",
      error: "That recording could not be read. Try again.",
    });
    expect(sidecar.received).toEqual([]);
  });

  test("a streamed body over the limit is dropped before the sidecar", async () => {
    const { handlers, sidecar } = await handlersFor();
    const piece = new Uint8Array(64 * 1024);
    const pieces = Math.ceil(MAX_SPEECH_WAV_BYTES / piece.length) + 10;
    const sent = { pieces: 0 };
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        if (sent.pieces === pieces) {
          controller.close();
          return;
        }
        sent.pieces += 1;
        controller.enqueue(piece);
      },
    });
    const response = await handlers.transcribe(
      new Request("http://localhost/api/voice/transcribe?language=en", {
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(400);
    expect(sent.pieces).toBeLessThan(pieces);
    expect(sidecar.received).toEqual([]);
  });

  test("the sidecar's failure is a plain sentence; its text stays in the log", async () => {
    const { handlers, logged } = await handlersFor({ fake: { status: 500 } });
    const response = await handlers.transcribe(recording("en"));
    expect(response.status).toBe(502);
    const body = await response.text();
    expect(body).toBe(
      JSON.stringify({
        code: "SPEECH_FAILED",
        error: "The voice service could not handle that. Try again.",
      }),
    );
    expect(logged).toEqual([
      "speech sidecar transcribe: HTTP 500 fake sidecar: model file missing at /models/x.bin",
    ]);
  });

  test("silence is told apart from a failure", async () => {
    const { handlers } = await handlersFor({ fake: { transcripts: { en: "" } } });
    const response = await handlers.transcribe(recording("en"));
    expect(response.status).toBe(422);
    expect(((await response.json()) as { code: string }).code).toBe(
      "SPEECH_NOTHING_HEARD",
    );
  });

  test("speak returns the sidecar's WAV and its time", async () => {
    const { handlers, sidecar } = await handlersFor();
    const response = await handlers.speak(
      new Request("http://localhost/api/voice/speak", {
        method: "POST",
        body: JSON.stringify({ text: "Your heart rate was steady.", language: "en" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(response.headers.get("x-speech-elapsed-ms")).toBe("8");
    expect(wavInfo(new Uint8Array(await response.arrayBuffer()))?.durationMs).toBe(250);
    expect(sidecar.received).toEqual([
      { kind: "speak", language: "en", text: "Your heart rate was steady." },
    ]);
  });

  test("speak refuses empty text", async () => {
    const { handlers, sidecar } = await handlersFor();
    const response = await handlers.speak(
      new Request("http://localhost/api/voice/speak", {
        method: "POST",
        body: JSON.stringify({ text: "  ", language: "en" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(sidecar.received).toEqual([]);
  });
});
