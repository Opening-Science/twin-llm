import { join, resolve } from "node:path";

/**
 * The wake word's files (#616, part 4). The kiosk listens for a short phrase
 * in the browser, on the machine, with Hey Buddy's models: three shared
 * models (sound to features, features to a speech embedding, and a voice
 * activity check that hears when someone stops talking) and one small model
 * per phrase. They are fetched by `bun run wake-word:fetch`, pinned by size
 * and SHA-256, into `data/wake-word` (gitignored), and served by
 * `/api/wake-word/<file>` with the model runtime from `onnxruntime-web`, so
 * the kiosk needs no network. The list is closed: nothing else is served.
 */

export const WAKE_WORD_SOURCE = Object.freeze({
  repo: "benjamin-paine/hey-buddy",
  /** The Hugging Face commit the files are read from. */
  revision: "68a13d58e216e8e4837559ae665ca3e9769b41c2",
  attribution:
    "Hey Buddy! models by Benjamin Paine (huggingface.co/benjamin-paine/hey-buddy), CC BY 4.0",
  /** The credit on screen while the kiosk listens: the models are used unchanged. */
  // Non-breaking spaces keep the licence on one line.
  screenCredit: "Wake word: Hey Buddy! by Benjamin Paine, CC\u00a0BY\u00a04.0",
});

export type WakeWordFile = Readonly<{
  /** The file's path in the Hugging Face repository. */
  source: string;
  bytes: number;
  sha256: string;
}>;

export const WAKE_WORD_SHARED = {
  "mel-spectrogram.onnx": {
    source: "pretrained/mel-spectrogram.onnx",
    bytes: 1_087_958,
    sha256: "ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f",
  },
  "speech-embedding.onnx": {
    source: "pretrained/speech-embedding.onnx",
    bytes: 1_326_578,
    sha256: "70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f",
  },
  "silero-vad.onnx": {
    source: "pretrained/silero-vad.onnx",
    bytes: 1_807_522,
    sha256: "a35ebf52fd3ce5f1469b2a36158dba761bc47b973ea3382b3186ca15b1f5af28",
  },
} as const satisfies Record<string, WakeWordFile>;

/**
 * The phrases a kiosk can listen for (`KIOSK_WAKE_WORD`). "Hey buddy" is
 * Hey Buddy's own model, a stand-in until the "Hey twin" model trained for
 * TwinLLM is in.
 */
export const WAKE_WORDS = {
  "hey-buddy": {
    phrase: "Hey buddy",
    file: {
      source: "models/hey-buddy.onnx",
      bytes: 1_186_048,
      sha256: "dfeb1222f8b45da7b151aa66882404632a4d058860828ac29a6756616fbaf397",
    },
  },
} as const satisfies Record<string, Readonly<{ phrase: string; file: WakeWordFile }>>;

export type WakeWordId = keyof typeof WAKE_WORDS;

export const WAKE_WORD_IDS = Object.keys(WAKE_WORDS) as [WakeWordId, ...WakeWordId[]];

export const isWakeWordId = (value: unknown): value is WakeWordId =>
  typeof value === "string" && Object.hasOwn(WAKE_WORDS, value);

/** The phrase's model file name: the id, so Hey Buddy names its result by it. */
export const wakeWordFileName = (id: WakeWordId): string => `${id}.onnx`;

/** Every fetched file by its served name. */
export const WAKE_WORD_FILES: Readonly<Record<string, WakeWordFile>> = {
  ...WAKE_WORD_SHARED,
  ...Object.fromEntries(
    WAKE_WORD_IDS.map((id) => [wakeWordFileName(id), WAKE_WORDS[id].file]),
  ),
};

/** The model runtime's files, served from `node_modules/onnxruntime-web/dist`. */
export const WAKE_WORD_RUNTIME_FILES = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
] as const;

/** Where the browser reads them all. */
export const WAKE_WORD_ROUTE = "/api/wake-word/";

export const wakeWordUrl = (file: WakeWordFile): string =>
  `https://huggingface.co/${WAKE_WORD_SOURCE.repo}/resolve/${WAKE_WORD_SOURCE.revision}/${file.source}`;

export const DEFAULT_WAKE_WORD_DIR = join("data", "wake-word");

export const resolveWakeWordDir = (cwd: string): string =>
  resolve(cwd, DEFAULT_WAKE_WORD_DIR);
