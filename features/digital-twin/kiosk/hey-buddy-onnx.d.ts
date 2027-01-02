/**
 * The parts of Hey Buddy's browser library (`hey-buddy-onnx`, Apache 2.0)
 * the kiosk's wake word uses (`kiosk-wake-word.ts`). The package ships no
 * types.
 */
declare module "hey-buddy-onnx/src/hey-buddy.js" {
  export type HeyBuddyOptions = Readonly<{
    modelPath: string | string[];
    vadModelPath: string;
    spectrogramModelPath: string;
    embeddingModelPath: string;
    wakeWordThreshold?: number;
    wakeWordInterval?: number;
  }>;

  export class HeyBuddy {
    constructor(options: HeyBuddyOptions);
    onDetected(names: string | string[], callback: () => void): void;
    onSpeechEnd(callback: () => void): void;
    speechEndCallbacks: unknown[];
    audioBuffer: Float32Array | null;
    detectedCallbacks: unknown[];
    recording: boolean;
    batcher: {
      initialized: boolean;
      /** Called with the rolling window each time a batch of new samples lands. */
      onBatch(callback: (window: Float32Array) => void): void;
      /** How many of the window's last samples are new, during that call. */
      batchIntervalCount: number;
      callbacks: unknown[];
      stream?: MediaStream;
      audioContext?: AudioContext;
    };
  }
}
