"use client";

import { SPEECH_SAMPLE_RATE } from "@/infrastructure/speech/wav";
import { WAKE_WORD_ROUTE, type WakeWordId } from "@/packages/wake-word/manifest";
import { KIOSK_CLIP_SECONDS } from "./kiosk-speech-limits";

/**
 * The kiosk's wake word (#616, part 4): Hey Buddy's models, run in the
 * browser by the model runtime, listen for one phrase.
 *
 * Before the phrase, the sound lives only in memory: Hey Buddy's rolling
 * window of two seconds, which its models read, and the recorder's own
 * 0.3 seconds (`WAKE_PRE_ROLL_SECONDS`), both overwritten as they go. Neither
 * leaves the browser. Once the phrase is heard, `QuestionRecorder` keeps
 * those 0.3 seconds (the phrase was heard by then, so it is the end of the
 * phrase or what came after it, never what came before) and what follows,
 * until the speaker stops. That, and only that, goes to the speech service on
 * this machine, as a held microphone's does. Hey Buddy's own recording is not
 * used: it reads its window while the window is still moving. Every file
 * comes from this app (`/api/wake-word/`), so the kiosk needs no network.
 */

/** The longest question taken after the wake word. */
// A second under the kiosk speech route's clip limit, so pre-roll and lag still fit.
export const MAX_WAKE_QUESTION_SECONDS = KIOSK_CLIP_SECONDS - 1;

/** Sound kept from just before the phrase was heard: the end of the phrase, or a word after it. */
export const WAKE_PRE_ROLL_SECONDS = 0.3;

/** A pause shorter than this after the phrase does not end the question. */
export const MIN_WAKE_QUESTION_SECONDS = 1;

const PRE_ROLL_SAMPLES = WAKE_PRE_ROLL_SECONDS * SPEECH_SAMPLE_RATE;
const MIN_SAMPLES = MIN_WAKE_QUESTION_SECONDS * SPEECH_SAMPLE_RATE;
const MAX_SAMPLES = MAX_WAKE_QUESTION_SECONDS * SPEECH_SAMPLE_RATE;

/**
 * Records the question after the wake word from the microphone's fresh
 * samples. Before the phrase it holds only the last 0.3 seconds, dropping
 * the rest as it comes; after it, the question until the speaker stops or it
 * reaches its longest. What it hands over it lets go of.
 */
export class QuestionRecorder {
  private recent: Float32Array[] = [];
  private recentLength = 0;
  private question: Float32Array[] | null = null;
  private questionLength = 0;

  constructor(private readonly onQuestion: (audio: Float32Array) => void) {}

  /** New samples from the microphone (copied: the caller's buffer moves on). */
  push(samples: Float32Array): void {
    const copy = samples.slice();
    if (this.question !== null) {
      this.question.push(copy);
      this.questionLength += copy.length;
      if (this.questionLength >= PRE_ROLL_SAMPLES + MAX_SAMPLES) this.finish();
      return;
    }
    this.recent.push(copy);
    this.recentLength += copy.length;
    while (
      this.recent.length > 1 &&
      this.recentLength - this.recent[0].length >= PRE_ROLL_SAMPLES
    ) {
      this.recentLength -= this.recent.shift()?.length ?? 0;
    }
  }

  /** The phrase was heard: the question starts with the last 0.3 seconds. */
  wake(): void {
    if (this.question !== null) return;
    const keep = Math.min(this.recentLength, PRE_ROLL_SAMPLES);
    const recent = join(this.recent, this.recentLength).subarray(
      this.recentLength - keep,
    );
    this.question = [recent];
    this.questionLength = recent.length;
    this.recent = [];
    this.recentLength = 0;
  }

  /** The speaker stopped: the question goes, unless it has barely begun. */
  speechEnd(): void {
    if (this.question !== null && this.questionLength >= PRE_ROLL_SAMPLES + MIN_SAMPLES) {
      this.finish();
    }
  }

  get recording(): boolean {
    return this.question !== null;
  }

  /** Drops everything, heard or not. */
  clear(): void {
    this.recent = [];
    this.recentLength = 0;
    this.question = null;
    this.questionLength = 0;
  }

  private finish(): void {
    const audio = join(this.question ?? [], this.questionLength).subarray(
      0,
      PRE_ROLL_SAMPLES + MAX_SAMPLES,
    );
    this.question = null;
    this.questionLength = 0;
    this.onQuestion(audio);
  }
}

const join = (parts: readonly Float32Array[], length: number): Float32Array => {
  const out = new Float32Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/**
 * What was heard after the wake word, without the phrase itself, should the
 * end of it still come along.
 */
export const withoutWakePhrase = (text: string, phrase: string): string => {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  const pattern = new RegExp(`^\\s*${words.join("[\\s,]+")}[\\s.,!?]*`, "i");
  const rest = text.replace(pattern, "");
  return rest.trim() === "" ? text : rest;
};

export type WakeWordEvents = Readonly<{
  /**
   * The phrase was heard. True when the question after it is wanted; only then
   * is it recorded.
   */
  onWake: () => boolean;
  /** The question, once the speaker stopped. */
  onQuestion: (audio: Float32Array) => void;
}>;

/** How often the release waits for a microphone that is still opening. */
const RELEASE_RETRY_MS = 200;
const RELEASE_TRIES = 50;

/**
 * Starts listening and resolves with a function that stops: it drops the
 * callbacks and any recording, and lets go of the microphone and the audio
 * graph, waiting for them when they are still opening. Rejects when the
 * runtime or the models cannot load.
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
  const recorder = new QuestionRecorder(events.onQuestion);
  const { batcher } = buddy;
  // Called as each batch lands, before the window moves on: the samples new
  // since the last batch are the window's last `batchIntervalCount`.
  batcher.onBatch((window) => {
    recorder.push(window.subarray(window.length - batcher.batchIntervalCount));
  });
  buddy.onDetected(id, () => {
    // Hey Buddy's own recording stays off; the recorder takes the question.
    buddy.recording = false;
    if (events.onWake()) recorder.wake();
  });
  buddy.onSpeechEnd(() => recorder.speechEnd());

  return () => {
    buddy.detectedCallbacks = [];
    buddy.speechEndCallbacks = [];
    buddy.recording = false;
    buddy.audioBuffer = null;
    recorder.clear();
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
