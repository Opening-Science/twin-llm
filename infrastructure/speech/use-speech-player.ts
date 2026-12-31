"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { browserVoices, localVoice, sayAll } from "./browser-speech";
import type { SpeechLanguage } from "./contract";
import { localSpeechSound, playSound, readPieces } from "./local-speech";
import { spokenChunks, spokenText } from "./spoken-text";

/**
 * Reads an answer aloud (docs/voice.md): with the speech service's voice when
 * it has one, else with the browser's own, which also reads on where the
 * service fails. Only ever a voice on this machine, so the answer goes
 * nowhere. The answer is cut into pieces of whole sentences and read in order.
 * One answer at a time: starting another, or `stop`, cancels the one being read.
 */

export type SpeechTimings = Readonly<{
  /** The answer it was for. */
  id: string;
  /** From the press (or the answer's end) to the first sound. */
  firstSoundMs: number;
}>;

export type SpeechPlayer = Readonly<{
  /** The id of the answer being read, or null. */
  speakingId: string | null;
  /** The answer whose reading failed last, with a plain sentence. */
  problem: Readonly<{ id: string; message: string }> | null;
  lastTimings: SpeechTimings | null;
  speak: (id: string, text: string, language: SpeechLanguage) => void;
  stop: () => void;
}>;

export const READ_ALOUD_FAILED = "The answer could not be read aloud. Try again.";

const LANGUAGE_WORDS: Readonly<Record<SpeechLanguage, string>> = {
  en: "English",
  de: "German",
};

/** When the browser has no voice of that language on this machine. */
export const noLocalVoice = (language: SpeechLanguage): string =>
  `This browser has no ${LANGUAGE_WORDS[language]} voice on this machine, so nothing is read aloud.`;

/** Reads with the browser's voice; a sentence when it has none for the language. */
const readInBrowser = async (
  pieces: readonly string[],
  language: SpeechLanguage,
  signal: AbortSignal,
  onFirstWords: () => void,
): Promise<string | null> => {
  if (!("speechSynthesis" in window)) return noLocalVoice(language);
  const synth = window.speechSynthesis;
  const voice = localVoice(await browserVoices(synth), language);
  if (signal.aborted) return null;
  if (voice === null) return noLocalVoice(language);
  await sayAll(synth, pieces, voice, language, signal, onFirstWords);
  return null;
};

/** `serviceSpeaks`: whether the speech service has a voice of its own. */
export const useSpeechPlayer = (serviceSpeaks: boolean): SpeechPlayer => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<SpeechPlayer["problem"]>(null);
  const [lastTimings, setLastTimings] = useState<SpeechTimings | null>(null);
  const current = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setSpeakingId(null);
  }, []);

  useEffect(() => stop, [stop]);

  const speak = useCallback(
    (id: string, text: string, language: SpeechLanguage) => {
      current.current?.abort();
      const controller = new AbortController();
      current.current = controller;
      const chunks = spokenChunks(spokenText(text, language));
      if (chunks.length === 0) {
        setSpeakingId(null);
        return;
      }
      setSpeakingId(id);
      setProblem(null);
      const started = performance.now();
      const { signal } = controller;
      // Once per answer, even where the browser's voice takes over partway.
      let heard = false;
      const onFirstWords = () => {
        if (heard || signal.aborted) return;
        heard = true;
        setLastTimings({ id, firstSoundMs: Math.round(performance.now() - started) });
      };
      const run = async (): Promise<string | null> => {
        const unread = serviceSpeaks
          ? await readPieces({
              pieces: chunks,
              sound: (piece, asking) => localSpeechSound(piece, language, asking),
              play: (sound, onStart) => playSound(sound, signal, onStart),
              signal,
              onFirstWords,
            })
          : chunks;
        if (signal.aborted || unread.length === 0) return null;
        return readInBrowser(unread, language, signal, onFirstWords);
      };
      void run()
        .catch(() => READ_ALOUD_FAILED)
        .then((message) => {
          if (message !== null && !controller.signal.aborted) setProblem({ id, message });
        })
        .finally(() => {
          if (current.current === controller) {
            current.current = null;
            setSpeakingId(null);
          }
        });
    },
    [serviceSpeaks],
  );

  return useMemo(
    () => ({ speakingId, problem, lastTimings, speak, stop }),
    [speakingId, problem, lastTimings, speak, stop],
  );
};
