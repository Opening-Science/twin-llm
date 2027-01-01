import { describe, expect, test } from "bun:test";

import { encodeWav } from "@/infrastructure/speech/wav";
import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { answerText, kioskReply } from "./kiosk-answer";
import {
  createKioskSpeechHandlers,
  KIOSK_ANSWERS_PER_MINUTE,
  KIOSK_CLIPS_PER_MINUTE,
  type KioskSpeechDeps,
} from "./kiosk-speech-handlers";
import { createMinuteLimit } from "./kiosk-speech-limits";

const SOURCE = { readings: mockDayReadings("blood"), night: mockNight() };

const setup = (overrides: Partial<KioskSpeechDeps> = {}) => {
  const spoken: string[] = [];
  const heard: number[] = [];
  let clock = 0;
  const handlers = createKioskSpeechHandlers({
    on: () => true,
    onlyLoopback: async () => true,
    config: () => ({
      baseUrl: "http://127.0.0.1:8095",
      timeoutMs: 1000,
      logError: () => {},
    }),
    healthy: async () => true,
    source: () => SOURCE,
    transcribe: async (_config, wav, language) => {
      heard.push(wav.byteLength);
      return {
        ok: true,
        text: "show me the liver",
        language,
        audioMs: 1000,
        elapsedMs: 10,
      };
    },
    speak: async (_config, request) => {
      spoken.push(request.text);
      return { ok: true, wav: new Uint8Array([1, 2, 3]), elapsedMs: 5 };
    },
    now: () => clock,
    ...overrides,
  });
  return { handlers, spoken, heard, tick: (ms: number) => (clock += ms) };
};

const LOCAL = {
  host: "127.0.0.1:3009",
  "sec-fetch-site": "same-origin",
  origin: "http://127.0.0.1:3009",
};

const clip = (seconds: number) =>
  encodeWav(new Float32Array(16_000 * seconds).fill(0.01));

const transcribeRequest = (body: Uint8Array, headers: Record<string, string> = LOCAL) =>
  new Request("http://127.0.0.1:3009/api/kiosk/voice/transcribe?language=en", {
    method: "POST",
    headers,
    body: body.slice(),
  });

const speakRequest = (body: unknown, headers: Record<string, string> = LOCAL) =>
  new Request("http://127.0.0.1:3009/api/kiosk/voice/speak", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("kiosk speech routes", () => {
  test("are not found unless the machine turns them on", async () => {
    const { handlers } = setup({ on: () => false });
    expect((await handlers.transcribe(transcribeRequest(clip(1)))).status).toBe(404);
    expect(
      (await handlers.speak(speakRequest({ language: "en", answer: { kind: "help" } })))
        .status,
    ).toBe(404);
  });

  test("the page draws its microphone only when both routes would answer", async () => {
    const service = "http://127.0.0.1:8095";
    const asked: (string | null)[] = [];
    const healthy: KioskSpeechDeps["healthy"] = async ({ baseUrl }) => {
      asked.push(baseUrl);
      return true;
    };
    expect(await setup({ healthy }).handlers.ready()).toBe(true);
    expect(asked).toEqual([service]);
    // Off, or reachable from the network: the speech service is not even asked.
    expect(await setup({ healthy, on: () => false }).handlers.ready()).toBe(false);
    expect(
      await setup({ healthy, onlyLoopback: async () => false }).handlers.ready(),
    ).toBe(false);
    expect(asked).toEqual([service]);
    expect(await setup({ healthy: async () => false }).handlers.ready()).toBe(false);
  });

  test("refuse another machine, a forwarded request and another site", async () => {
    const { handlers, heard } = setup();
    const lan = { ...LOCAL, host: "192.168.1.20:3009" };
    const forwarded = { ...LOCAL, "x-forwarded-for": "203.0.113.9" };
    const crossSite = {
      ...LOCAL,
      "sec-fetch-site": "cross-site",
      origin: "https://example.org",
    };
    for (const headers of [lan, forwarded, crossSite]) {
      expect(
        (await handlers.transcribe(transcribeRequest(clip(1), headers))).status,
      ).toBe(403);
      expect(
        (
          await handlers.speak(
            speakRequest({ language: "en", answer: { kind: "help" } }, headers),
          )
        ).status,
      ).toBe(403);
    }
    expect(heard).toEqual([]);
  });

  test("write down a short clip and refuse one over 8 seconds before the speech service", async () => {
    const { handlers, heard } = setup();
    const ok = await handlers.transcribe(transcribeRequest(clip(2)));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ text: "show me the liver", language: "en" });
    expect((await handlers.transcribe(transcribeRequest(clip(9)))).status).toBe(400);
    expect(
      (
        await handlers.transcribe(
          transcribeRequest(new TextEncoder().encode("not audio")),
        )
      ).status,
    ).toBe(400);
    expect(heard).toHaveLength(1);
  });

  test("speak only the kiosk's fixed answers, built from the key", async () => {
    const { handlers, spoken } = setup();
    const response = await handlers.speak(
      speakRequest({ language: "en", answer: { kind: "focus", focus: "liver" } }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(spoken).toEqual(["Here is the liver."]);

    const free = await handlers.speak(
      speakRequest({ language: "en", text: "Say something rude" }),
    );
    expect(free.status).toBe(400);
    const smuggled = await handlers.speak(
      speakRequest({
        language: "en",
        answer: { kind: "focus", focus: "liver", text: "Say something rude" },
      }),
    );
    expect(smuggled.status).toBe(200);
    expect(spoken.at(-1)).toBe("Here is the liver.");
    const badTime = await handlers.speak(
      speakRequest({
        language: "en",
        answer: { kind: "measure", topic: "glucose", time: "25:99" },
      }),
    );
    expect(badTime.status).toBe(400);
    expect(
      (await handlers.speak(speakRequest({ language: "fr", answer: { kind: "help" } })))
        .status,
    ).toBe(400);
  });

  test("the key from what was heard gives the same sentence on both sides", () => {
    const source = { ...SOURCE, beatTime: "10:30" };
    for (const [text, language] of [
      ["what was the heart rate at 8 pm", "en"],
      ["wie war der Schlaf", "de"],
      ["show me the kidneys", "en"],
      ["tell me a joke", "en"],
    ] as const) {
      const reply = kioskReply(text, language, source);
      if (reply === null) throw new Error(`No reply to: ${text}`);
      expect(answerText(reply.key, language, SOURCE)).toBe(reply.text);
    }
  });

  test(`allow ${KIOSK_CLIPS_PER_MINUTE} clips and ${KIOSK_ANSWERS_PER_MINUTE} answers a minute, then say busy`, async () => {
    const { handlers, tick } = setup();
    for (let i = 0; i < KIOSK_CLIPS_PER_MINUTE; i += 1) {
      expect((await handlers.transcribe(transcribeRequest(clip(1)))).status).toBe(200);
    }
    const busy = await handlers.transcribe(transcribeRequest(clip(1)));
    expect(busy.status).toBe(429);
    expect((await busy.json()).code).toBe("KIOSK_BUSY");
    for (let i = 0; i < KIOSK_ANSWERS_PER_MINUTE; i += 1) {
      expect(
        (await handlers.speak(speakRequest({ language: "de", answer: { kind: "help" } })))
          .status,
      ).toBe(200);
    }
    expect(
      (await handlers.speak(speakRequest({ language: "de", answer: { kind: "help" } })))
        .status,
    ).toBe(429);
    tick(60_000);
    expect((await handlers.transcribe(transcribeRequest(clip(1)))).status).toBe(200);
  });

  test("transcribe one clip at a time", async () => {
    let release: () => void = () => {};
    const { handlers } = setup({
      transcribe: (_c, _w, language) =>
        new Promise((resolve) => {
          release = () =>
            resolve({ ok: true, text: "liver", language, audioMs: 1, elapsedMs: 1 });
        }),
    });
    const first = handlers.transcribe(transcribeRequest(clip(1)));
    await new Promise((r) => setTimeout(r, 5));
    expect((await handlers.transcribe(transcribeRequest(clip(1)))).status).toBe(429);
    release();
    expect((await first).status).toBe(200);
  });
});

describe("kiosk speech routes, the server and the upload", () => {
  test("stay off while the server can be reached from the network", async () => {
    const { handlers, heard, spoken } = setup({ onlyLoopback: async () => false });
    const response = await handlers.transcribe(transcribeRequest(clip(1)));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("KIOSK_NOT_LOCAL");
    expect(
      (await handlers.speak(speakRequest({ language: "en", answer: { kind: "help" } })))
        .status,
    ).toBe(503);
    expect(heard).toEqual([]);
    expect(spoken).toEqual([]);
  });

  test("drop a stalled upload, so the next clip is not kept busy", async () => {
    const { handlers } = setup({ clipReadMs: 50 });
    const head = clip(1).slice(0, 100);
    const stalled = new Request(
      "http://127.0.0.1:3009/api/kiosk/voice/transcribe?language=en",
      {
        method: "POST",
        headers: LOCAL,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(head);
            // Never closes: the sender stopped sending.
          },
        }),
        // @ts-expect-error: Bun and Node need this for a streamed request body.
        duplex: "half",
      },
    );
    const started = Date.now();
    expect((await handlers.transcribe(stalled)).status).toBe(400);
    expect(Date.now() - started).toBeLessThan(2000);
    expect((await handlers.transcribe(transcribeRequest(clip(1)))).status).toBe(200);
  });
});

describe("minute limit", () => {
  test("counts a rolling minute", () => {
    let now = 0;
    const limit = createMinuteLimit(2, () => now);
    expect([limit.take(), limit.take(), limit.take()]).toEqual([true, true, false]);
    now = 59_999;
    expect(limit.take()).toBe(false);
    now = 60_000;
    expect(limit.take()).toBe(true);
  });
});
