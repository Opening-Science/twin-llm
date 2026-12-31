import type { SpeechLanguage } from "./contract";

/**
 * Reading aloud with the speech service's own voice (docs/voice.md): each
 * piece of an answer is made into sound on this machine through the app's
 * `/api/voice/speak`, then played. The next piece is asked for while one
 * plays, so there is no long gap between them. Where a piece cannot be made
 * or played, reading stops and the caller goes on with the browser's voice.
 */

/** How long one piece may take before the browser's voice reads instead. */
export const LOCAL_SPEECH_WAIT_MS = 5000;

/** One piece as sound; null when the service has no voice, fails or is too slow. */
export const localSpeechSound = async (
  text: string,
  language: SpeechLanguage,
  signal: AbortSignal,
  waitMs: number = LOCAL_SPEECH_WAIT_MS,
): Promise<Blob | null> => {
  try {
    const response = await fetch("/api/voice/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, language }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(waitMs)]),
    });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
};

/**
 * Plays one sound to its end. Stopping it settles quietly; a sound the
 * browser cannot or may not play rejects.
 */
export const playSound = (
  sound: Blob,
  signal: AbortSignal,
  onStart: () => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const url = URL.createObjectURL(sound);
    const audio = new Audio(url);
    const settle = (finish: () => void) => {
      signal.removeEventListener("abort", onAbort);
      URL.revokeObjectURL(url);
      finish();
    };
    const onAbort = () => {
      audio.pause();
      settle(resolve);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    audio.addEventListener("playing", onStart, { once: true });
    audio.addEventListener("ended", () => settle(resolve), { once: true });
    audio.addEventListener(
      "error",
      () => settle(() => reject(new Error("The sound could not be played."))),
      { once: true },
    );
    // Pausing on a stop rejects `play` too; the promise has settled by then.
    audio.play().catch((error: unknown) => settle(() => reject(error)));
  });

type ReadPieces = Readonly<{
  pieces: readonly string[];
  /** Never rejects: null is a piece without sound. */
  sound: (piece: string) => Promise<Blob | null>;
  play: (sound: Blob, onStart: () => void) => Promise<void>;
  signal: AbortSignal;
  /** Runs once, when the first piece is heard. */
  onFirstWords: () => void;
}>;

/**
 * Reads the pieces in order and returns those it could not, for the browser's
 * voice: none when all were read, or when the reading was stopped.
 */
export const readPieces = async ({
  pieces,
  sound,
  play,
  signal,
  onFirstWords,
}: ReadPieces): Promise<readonly string[]> => {
  const readFrom = async (
    index: number,
    made: Promise<Blob | null>,
  ): Promise<readonly string[]> => {
    const wav = await made;
    if (signal.aborted) return [];
    if (wav === null) return pieces.slice(index);
    const following = pieces[index + 1];
    const next = following === undefined ? null : sound(following);
    try {
      await play(wav, index === 0 ? onFirstWords : () => undefined);
    } catch {
      return signal.aborted ? [] : pieces.slice(index);
    }
    if (signal.aborted || next === null) return [];
    return readFrom(index + 1, next);
  };
  const first = pieces[0];
  return first === undefined ? [] : readFrom(0, sound(first));
};
