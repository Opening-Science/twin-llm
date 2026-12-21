"use client";

import { WAKE_WORD_ROUTE, type WakeWordId } from "@/packages/wake-word/manifest";
import { SPEECH_SAMPLE_RATE } from "@/infrastructure/speech/wav";

/**
 * The kiosk's wake word (#616, part 4): Hey Buddy's models, run in the
 * browser by the model runtime, listen for one phrase. Before the phrase
 * the sound lives only in a rolling second of memory and goes nowhere. After
 * it, Hey Buddy records until the speaker stops, and that recording, and only
 * that, goes to the speech service on this machine, as a held microphone's
 * does. Every file comes from this app (`/api/wake-word/`), so the kiosk
 * needs no network.
 */

/** The longest question taken after the wake word; the rest is dropped. */
export const MAX_WAKE_QUESTION_SECONDS = 15;

/** The recording cut to the longest question, at the speech service's rate. */
export const clipQuestion = (
  audio: Float32Array,
  maxSeconds: number = MAX_WAKE_QUESTION_SECONDS,
): Float32Array =>
  audio.subarray(0, Math.min(audio.length, maxSeconds * SPEECH_SAMPLE_RATE));

/**
 * What was heard after the wake word, without the phrase itself: the
 * recording starts as the phrase ends, so its last words often come along.
 */
export const withoutWakePhrase = (text: string, phrase: string): string => {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  const pattern = new RegExp(`^\\s*${words.join("[\\s,]+")}[\\s.,!?]*`, "i");
  const rest = text.replace(pattern, "");
  return rest.trim() === "" ? text : rest;
};

export type WakeWordEvents = Readonly<{
  /** The phrase was heard; recording the question has started. */
  onWake: () => void;
  /** The question, once the speaker stopped. */
  onQuestion: (audio: Float32Array) => void;
}>;

/** How often the release waits for a microphone that is still opening. */
const RELEASE_RETRY_MS = 200;
const RELEASE_TRIES = 50;

/**
 * Starts listening and resolves with a function that stops: it drops the
 * callbacks and lets go of the microphone and the audio graph, waiting for
 * them when they are still opening. Rejects when the runtime or the models
 * cannot load.
 */
export const startWakeWord = async (
  id: WakeWordId,
  events: WakeWordEvents,
): Promise<() => void> => {
  // The processor-only build: the kiosk needs no WebGPU, and the GPU stays free.
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.wasmPaths = WAKE_WORD_ROUTE;
  // Threads need a cross-origin isolated page; one is plenty for these models.
  ort.env.wasm.numThreads = 1;
  // Hey Buddy reads the runtime from here before trying to import it itself.
  (globalThis as { ort?: unknown }).ort = ort;
  // Load the phrase's model once first, so a runtime or model that cannot
  // load fails here, and the screen never says it listens when it cannot.
  const check = await ort.InferenceSession.create(`${WAKE_WORD_ROUTE}${id}.onnx`);
  await check.release();
  const { HeyBuddy } = await import("hey-buddy-onnx/src/hey-buddy.js");
  const buddy = new HeyBuddy({
    modelPath: `${WAKE_WORD_ROUTE}${id}.onnx`,
    vadModelPath: `${WAKE_WORD_ROUTE}silero-vad.onnx`,
    spectrogramModelPath: `${WAKE_WORD_ROUTE}mel-spectrogram.onnx`,
    embeddingModelPath: `${WAKE_WORD_ROUTE}speech-embedding.onnx`,
  });
  buddy.onDetected(id, events.onWake);
  buddy.onRecording((audio) => events.onQuestion(clipQuestion(audio)));

  return () => {
    buddy.detectedCallbacks = [];
    buddy.recordingCallbacks = [];
    buddy.recording = false;
    let tries = 0;
    const release = () => {
      const { batcher } = buddy;
      if (batcher.initialized || batcher.stream !== undefined) {
        batcher.callbacks = [];
        batcher.stream?.getTracks().forEach((track) => track.stop());
        void batcher.audioContext?.close();
      } else if (tries < RELEASE_TRIES) {
        tries += 1;
        setTimeout(release, RELEASE_RETRY_MS);
      }
    };
    release();
  };
};
