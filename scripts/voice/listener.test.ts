import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, expect, test } from "bun:test";

import { speakText } from "@/infrastructure/speech/sidecar-client";
import { encodeWav } from "@/infrastructure/speech/wav";

import { sidecarListener } from "./listener";
import { createSpeechSidecar, type SpeechEngines } from "./speech-sidecar";

/** The whole way over HTTP: the app's client, the listener and the sidecar. */

const cleanUps: (() => void)[] = [];
afterEach(() => {
  for (const cleanUp of cleanUps.splice(0)) cleanUp();
});

const startSidecar = async (speak: NonNullable<SpeechEngines["speak"]>) => {
  const workDir = mkdtempSync(join(tmpdir(), "voice-listener-test-"));
  const logged: string[] = [];
  const handle = createSpeechSidecar({
    engines: {
      health: { status: "ok", stt: { engine: "none", model: "none" }, tts: null },
      transcribe: () => Promise.resolve(""),
      speak,
    },
    workDir,
    log: (line) => logged.push(line),
  });
  const server = createServer(sidecarListener(handle));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanUps.push(() => {
    server.closeAllConnections();
    server.close();
    rmSync(workDir, { recursive: true, force: true });
  });
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, logged };
};

const writeTone = (path: string) => writeFileSync(path, encodeWav(new Float32Array(160)));

test("an answer comes back over HTTP", async () => {
  const { baseUrl } = await startSidecar((_text, _language, out) => {
    writeTone(out);
    return Promise.resolve();
  });
  const result = await speakText(
    { baseUrl, timeoutMs: 5000 },
    { text: "Hello.", language: "en" },
    new AbortController().signal,
  );
  expect(result.ok).toBe(true);
});

test("a caller that goes away aborts its request in the sidecar, and only its own", async () => {
  const signals = new Map<string, AbortSignal>();
  const reached = Promise.withResolvers<void>();
  const noticed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { baseUrl, logged } = await startSidecar(async (text, _language, out, signal) => {
    if (signal === undefined) throw new Error("no signal");
    signals.set(text, signal);
    signal.addEventListener("abort", () => noticed.resolve());
    if (signals.size === 2) reached.resolve();
    await release.promise;
    signal.throwIfAborted();
    writeTone(out);
  });
  const errors: string[] = [];
  const config = {
    baseUrl,
    timeoutMs: 5000,
    logError: (message: string) => errors.push(message),
  };
  const cancel = new AbortController();
  const gone = speakText(config, { text: "Old.", language: "en" }, cancel.signal);
  const kept = speakText(config, { text: "New.", language: "en" });
  await reached.promise;
  cancel.abort();
  expect((await gone).ok).toBe(false);
  await noticed.promise;
  release.resolve();
  expect((await kept).ok).toBe(true);
  expect(signals.get("Old.")?.aborted).toBe(true);
  expect(signals.get("New.")?.aborted).toBe(false);
  expect(logged).toContain("speak en cancelled");
  // Stopping an answer is not a fault, so the app's log stays quiet.
  expect(errors).toEqual([]);
});
