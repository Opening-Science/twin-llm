import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, describe, expect, test } from "bun:test";

import { speechEngines } from "./engines";
import {
  KOKORO_WORKER,
  type KokoroVoice,
  type LocalKokoro,
  localKokoro,
  startKokoro,
  withKokoro,
} from "./kokoro";

/**
 * Kokoro against a stand-in program that answers the way
 * `python/voice/kokoro_worker.py` does, so no Python, model or sound is
 * needed. The worker's own tests are beside it.
 */

const dir = mkdtempSync(join(tmpdir(), "voice-kokoro-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const started: KokoroVoice[] = [];
afterEach(() => {
  for (const voice of started.splice(0)) voice.stop();
});

/** A stand-in for the person's Python: `onRequest` runs with `request` and `reply`. */
const standIn = (name: string, onRequest: string, atStart = ""): LocalKokoro => {
  const path = join(dir, name);
  writeFileSync(
    path,
    `#!${process.execPath}
const { appendFileSync, writeFileSync } = require("node:fs");
const reply = (body) => process.stdout.write(JSON.stringify(body) + "\\n");
appendFileSync(${JSON.stringify(`${path}.starts`)}, JSON.stringify({ argv: process.argv.slice(2), env: Object.keys(process.env) }) + "\\n");
${atStart}
reply({ ready: true });
require("node:readline").createInterface({ input: process.stdin }).on("line", async (line) => {
  const request = JSON.parse(line);
  ${onRequest}
}).on("close", () => process.exit(0));
`,
  );
  chmodSync(path, 0o755);
  return {
    python: path,
    voices: { en: "/m/en/voices/af_heart.pt", de: "/m/de/voices/thorsten.pt" },
  };
};

const starts = (kokoro: LocalKokoro): { argv: string[]; env: string[] }[] =>
  readFileSync(`${kokoro.python}.starts`, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { argv: string[]; env: string[] });

const start = async (
  kokoro: LocalKokoro,
  limits = { startMs: 10_000, speakMs: 10_000 },
): Promise<KokoroVoice> => {
  const voice = await startKokoro(kokoro, limits);
  started.push(voice);
  return voice;
};

const WRITE = `writeFileSync(request.out, request.language + ": " + request.text); reply({ id: request.id, ok: true });`;

describe("localKokoro", () => {
  test("off unless a person names their own Kokoro", () => {
    expect(localKokoro({})).toEqual({ ok: true, kokoro: null });
    expect(localKokoro({ VOICE_KOKORO_EN: " " })).toEqual({ ok: true, kokoro: null });
  });

  test("on with the Python and both voices", () => {
    expect(
      localKokoro({
        VOICE_KOKORO_PYTHON: "/k/bin/python",
        VOICE_KOKORO_EN: "/m/en.pt",
        VOICE_KOKORO_DE: "/m/de.pt",
      }),
    ).toEqual({
      ok: true,
      kokoro: { python: "/k/bin/python", voices: { en: "/m/en.pt", de: "/m/de.pt" } },
    });
  });

  test("half a Kokoro names what is missing", () => {
    expect(localKokoro({ VOICE_KOKORO_DE: "/m/de.pt" })).toEqual({
      ok: false,
      missing: ["VOICE_KOKORO_PYTHON", "VOICE_KOKORO_EN"],
    });
  });
});

describe("startKokoro", () => {
  test("one program reads every answer, in the order asked", async () => {
    const kokoro = standIn("reads", WRITE);
    const voice = await start(kokoro);
    const text = `Dein Herz: "ruhig";\n$(echo nein) & gut.`;
    await Promise.all([
      voice.speak(text, "de", join(dir, "de.wav")),
      voice.speak("Hello.", "en", join(dir, "en.wav")),
    ]);
    expect(readFileSync(join(dir, "de.wav"), "utf8")).toBe(`de: ${text}`);
    expect(readFileSync(join(dir, "en.wav"), "utf8")).toBe("en: Hello.");
    expect(starts(kokoro)).toHaveLength(1);
  });

  test("gives it the voices, and neither the text nor the app's environment", async () => {
    process.env.KOKORO_TEST_SECRET = "x";
    const kokoro = standIn("private", WRITE);
    const voice = await start(kokoro);
    delete process.env.KOKORO_TEST_SECRET;
    await voice.speak("Your heart.", "en", join(dir, "p.wav"));
    const [only] = starts(kokoro);
    expect(only?.argv).toEqual([
      "-I",
      "-u",
      KOKORO_WORKER,
      "--en",
      kokoro.voices.en,
      "--de",
      kokoro.voices.de,
    ]);
    expect(only?.env).not.toContain("KOKORO_TEST_SECRET");
  });

  test("an answer cancelled before its turn is left out; the one being read is finished", async () => {
    const kokoro = standIn(
      "cancels",
      `appendFileSync(process.argv[1] + ".read", request.text + "\\n"); await new Promise((r) => setTimeout(r, 100)); ${WRITE}`,
    );
    const voice = await start(kokoro);
    const first = new AbortController();
    const second = new AbortController();
    const reading = voice.speak("first", "en", join(dir, "c1.wav"), first.signal);
    const waiting = voice.speak("second", "en", join(dir, "c2.wav"), second.signal);
    const next = voice.speak("third", "en", join(dir, "c3.wav"));
    await Bun.sleep(20);
    first.abort();
    second.abort();
    await expect(waiting).rejects.toThrow();
    await Promise.all([reading, next]);
    expect(readFileSync(`${kokoro.python}.read`, "utf8")).toBe("first\nthird\n");
    expect(starts(kokoro)).toHaveLength(1);
  });

  test("a failed answer says its kind, and the next one is still read", async () => {
    const voice = await start(
      standIn(
        "fails",
        `if (request.text === "bad") reply({ id: request.id, ok: false, error: "PieceTooLong" }); else { ${WRITE} }`,
      ),
    );
    await expect(voice.speak("bad", "en", join(dir, "f.wav"))).rejects.toThrow(
      "Kokoro failed: PieceTooLong",
    );
    await voice.speak("good", "en", join(dir, "g.wav"));
    expect(readFileSync(join(dir, "g.wav"), "utf8")).toBe("en: good");
  });

  test("a program that ends fails that answer without its output, and is started again", async () => {
    const kokoro = standIn(
      "ends",
      `if (request.text === "bad") { process.stderr.write("quoted: bad"); process.exit(7); } ${WRITE}`,
    );
    const voice = await start(kokoro);
    await expect(voice.speak("bad", "en", join(dir, "e.wav"))).rejects.toThrow(
      /^Kokoro ended with 7$/,
    );
    await voice.speak("good", "en", join(dir, "e.wav"));
    expect(starts(kokoro)).toHaveLength(2);
  });

  test("a program that hangs is stopped at the time limit, and the next answer is read", async () => {
    const kokoro = standIn("hangs", `if (request.text === "bad") return; ${WRITE}`);
    const voice = await start(kokoro, { startMs: 10_000, speakMs: 1000 });
    await expect(voice.speak("bad", "en", join(dir, "h.wav"))).rejects.toThrow(
      "Kokoro took too long to answer",
    );
    await voice.speak("good", "en", join(dir, "h.wav"));
    expect(starts(kokoro)).toHaveLength(2);
  });

  test("a start that fails says why", async () => {
    const kokoro = standIn(
      "no-start",
      WRITE,
      `process.stderr.write("Kokoro cannot start: this Python has no kokoro.\\n"); process.exit(1);`,
    );
    await expect(startKokoro(kokoro)).rejects.toThrow("this Python has no kokoro");
    await expect(startKokoro({ ...kokoro, python: join(dir, "none") })).rejects.toThrow();
  });

  test("once stopped it reads nothing more and starts nothing", async () => {
    const kokoro = standIn("stopped", WRITE);
    const voice = await start(kokoro);
    voice.stop();
    await expect(voice.speak("Hello.", "en", join(dir, "s.wav"))).rejects.toThrow(
      "Kokoro is not running",
    );
    expect(starts(kokoro)).toHaveLength(1);
  });
});

test("health names Kokoro and its voices, not their folders", () => {
  const setup = { whisper: { bin: "w", model: "/m/ggml-small-q5_1.bin", threads: 4 } };
  const kokoro = standIn("health", WRITE);
  const engines = withKokoro(speechEngines(setup, null), kokoro, () => Promise.resolve());
  expect(engines.health).toEqual({
    status: "ok",
    stt: { engine: "whisper.cpp", model: "ggml-small-q5_1.bin" },
    tts: { engine: "kokoro", voices: { en: "af_heart", de: "thorsten" } },
  });
});
