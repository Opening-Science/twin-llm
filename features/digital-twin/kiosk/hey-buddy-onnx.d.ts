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
    onRecording(callback: (audio: Float32Array) => void): void;
    detectedCallbacks: unknown[];
    recordingCallbacks: unknown[];
    recording: boolean;
    batcher: {
      initialized: boolean;
      callbacks: unknown[];
      stream?: MediaStream;
      audioContext?: AudioContext;
    };
  }
}
