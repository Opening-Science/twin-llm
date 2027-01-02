import { spawn } from "node:child_process";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";

import { z } from "zod";

import type { SpeechLanguage } from "@/infrastructure/speech/contract";

import type { SpeechEngines } from "./speech-sidecar";

/**
 * A person's own Kokoro as the sidecar's voice (docs/voice.md). Kokoro takes
 * seconds to load, so it runs as one program that stays up
 * (`python/voice/kokoro_worker.py`), on the CPU and offline, with a line of
 * JSON per request on its stdin. The text is never in its arguments, and what
 * its libraries print is dropped once it is ready, because a warning can quote
 * the text. The repo never fetches Kokoro, its Python or its voices.
 */

export type LocalKokoro = Readonly<{
  /** The Python that Kokoro is installed in, a path or a name on PATH. */
  python: string;
  /** A voice file (`<model>/voices/<voice>.pt`) per language. */
  voices: Readonly<Record<SpeechLanguage, string>>;
}>;

const KOKORO_ENV = ["VOICE_KOKORO_PYTHON", "VOICE_KOKORO_EN", "VOICE_KOKORO_DE"] as const;

/**
 * A person's own Kokoro from the environment: off unless all three are set,
 * and a plain list of what is missing when only some are. Pure.
 */
export const localKokoro = (
  env: Readonly<Record<string, string | undefined>>,
):
  | Readonly<{ ok: true; kokoro: LocalKokoro | null }>
  | Readonly<{ ok: false; missing: readonly string[] }> => {
  const value = (name: (typeof KOKORO_ENV)[number]) => env[name]?.trim() ?? "";
  const missing = KOKORO_ENV.filter((name) => value(name) === "");
  if (missing.length === KOKORO_ENV.length) return { ok: true, kokoro: null };
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    kokoro: {
      python: value("VOICE_KOKORO_PYTHON"),
      voices: { en: value("VOICE_KOKORO_EN"), de: value("VOICE_KOKORO_DE") },
    },
  };
};

export const KOKORO_WORKER = join(
  import.meta.dirname,
  "../../python/voice/kokoro_worker.py",
);

const replySchema = z.union([
  z.object({ ready: z.literal(true) }),
  z.object({
    id: z.number().int().nullable(),
    ok: z.boolean(),
    error: z.string().optional(),
  }),
]);

/** Longest wait for the models to load, and for one answer. */
const START_TIMEOUT_MS = 60_000;
const SPEAK_TIMEOUT_MS = 60_000;
const STDERR_KEPT = 4000;

type Worker = Readonly<{
  speak: (text: string, language: SpeechLanguage, outPath: string) => Promise<void>;
  stop: () => void;
  /** False once the program has ended or was stopped. */
  running: () => boolean;
}>;

type Limits = Readonly<{ startMs: number; speakMs: number }>;

const startWorker = (kokoro: LocalKokoro, limits: Limits): Promise<Worker> =>
  new Promise((resolve, reject) => {
    const args = ["-I", "-u", KOKORO_WORKER];
    args.push("--en", kokoro.voices.en, "--de", kokoro.voices.de);
    const child = spawn(kokoro.python, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        NODE_ENV: "production",
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: process.env.HOME ?? "",
      },
    });
    let ready = false;
    let running = true;
    let startErrors = "";
    let nextId = 1;
    let waiting: Readonly<{ id: number; settle: (error?: Error) => void }> | null = null;

    const end = (error: Error) => {
      running = false;
      clearTimeout(startTimer);
      child.kill("SIGKILL");
      waiting?.settle(error);
      reject(error);
    };
    const startTimer = setTimeout(
      () => end(new Error("Kokoro took too long to start")),
      limits.startMs,
    );

    const speak: Worker["speak"] = (text, language, out) =>
      new Promise((done, failed) => {
        if (!running) {
          failed(new Error("Kokoro is not running"));
          return;
        }
        const id = nextId++;
        const timer = setTimeout(
          () => end(new Error("Kokoro took too long to answer")),
          limits.speakMs,
        );
        waiting = {
          id,
          settle: (error) => {
            clearTimeout(timer);
            waiting = null;
            if (error === undefined) done();
            else failed(error);
          },
        };
        child.stdin.write(`${JSON.stringify({ id, text, language, out })}\n`, "utf8");
      });

    child.stderr.on("data", (chunk: Buffer) => {
      if (!ready)
        startErrors = (startErrors + chunk.toString("utf8")).slice(-STDERR_KEPT);
    });
    // A worker that ends closes the pipe; "close" below says so.
    child.stdin.on("error", () => undefined);
    child.on("error", end);
    child.on("close", (code) =>
      end(
        new Error(
          ready
            ? `Kokoro ended with ${code}`
            : `Kokoro did not start (${code}): ${startErrors.trim()}`,
        ),
      ),
    );
    createInterface({ input: child.stdout }).on("line", (line) => {
      let reply: z.infer<typeof replySchema>;
      try {
        reply = replySchema.parse(JSON.parse(line));
      } catch {
        end(new Error("Kokoro answered with something else"));
        return;
      }
      if ("ready" in reply) {
        ready = true;
        startErrors = "";
        clearTimeout(startTimer);
        resolve({
          speak,
          stop: () => end(new Error("Kokoro was stopped")),
          running: () => running,
        });
      } else if (waiting !== null && reply.id === waiting.id) {
        waiting.settle(
          reply.ok ? undefined : new Error(`Kokoro failed: ${reply.error ?? "unknown"}`),
        );
      }
    });
  });

export type KokoroVoice = Readonly<{
  /**
   * Reads a text into a WAV file; one at a time, the others wait their turn. One
   * cancelled before its turn is left out; one being read is finished, because
   * stopping it would mean loading the voices again.
   */
  speak: NonNullable<SpeechEngines["speak"]>;
  stop: () => void;
}>;

/**
 * Starts Kokoro and waits until its voices are loaded; rejects with a plain
 * reason when it cannot. A worker that ends later is started again by the next
 * request.
 */
export const startKokoro = async (
  kokoro: LocalKokoro,
  limits: Limits = { startMs: START_TIMEOUT_MS, speakMs: SPEAK_TIMEOUT_MS },
): Promise<KokoroVoice> => {
  let worker = await startWorker(kokoro, limits);
  let stopped = false;
  let turn: Promise<unknown> = Promise.resolve();
  return {
    speak: (text, language, outPath, signal) => {
      const mine = turn.then(async () => {
        signal?.throwIfAborted();
        if (!stopped && !worker.running()) {
          const next = await startWorker(kokoro, limits);
          // `stop` may have come while it was loading.
          if (stopped) next.stop();
          worker = next;
        }
        await worker.speak(text, language, outPath);
      });
      turn = mine.catch(() => undefined);
      return mine;
    },
    stop: () => {
      stopped = true;
      worker.stop();
    },
  };
};

/** `…/voices/af_heart.pt` → `af_heart`. */
const voiceName = (path: string): string => basename(path).replace(/\.pt$/, "");

/** The sidecar's engines with Kokoro as the voice. */
export const withKokoro = (
  engines: SpeechEngines,
  kokoro: LocalKokoro,
  speak: KokoroVoice["speak"],
): SpeechEngines => ({
  ...engines,
  health: {
    ...engines.health,
    tts: {
      engine: "kokoro",
      voices: { en: voiceName(kokoro.voices.en), de: voiceName(kokoro.voices.de) },
    },
  },
  speak,
});
