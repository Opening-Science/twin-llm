"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import {
  type SpeechPlayer,
  useSpeechPlayer,
} from "@/infrastructure/speech/use-speech-player";

import type { KioskReply } from "./kiosk-answer";
import { kioskAnswerSound, playKioskAnswer } from "./kiosk-speech-client";

/**
 * Reads the kiosk's answers aloud: with the local voice set up on this
 * machine first, through the kiosk's own route, and with the browser's own
 * local voice when that gives no sound. One answer at a time: starting
 * another, or `stop`, ends the one being read.
 */

export type KioskPlayer = Readonly<{
  /** The id of the answer being made or read, or null. */
  speakingId: string | null;
  /** Why the last answer was not read aloud, in a plain sentence. */
  problem: string | null;
  speak: (id: string, reply: KioskReply, language: SpeechLanguage) => void;
  stop: SpeechPlayer["stop"];
}>;

/** Plays a sound to its end, or until stopped; rejects when it will not play. */
const playSound = (sound: Blob, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(sound);
    const audio = new Audio(url);
    const settle = (done: () => void) => {
      signal.removeEventListener("abort", onAbort);
      audio.pause();
      URL.revokeObjectURL(url);
      done();
    };
    const onAbort = () => settle(resolve);
    signal.addEventListener("abort", onAbort, { once: true });
    audio.addEventListener("ended", () => settle(resolve), { once: true });
    audio.play().catch((error: unknown) => settle(() => reject(error)));
    audio.addEventListener(
      "error",
      () => settle(() => reject(new Error("The answer's sound could not be played."))),
      { once: true },
    );
  });

export const useKioskPlayer = (): KioskPlayer => {
  const browser = useSpeechPlayer();
  const { speak: speakInBrowser, stop: stopBrowser } = browser;
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setPlayingId(null);
    stopBrowser();
  }, [stopBrowser]);

  useEffect(() => stop, [stop]);

  const speak = useCallback(
    (id: string, reply: KioskReply, language: SpeechLanguage) => {
      stop();
      const controller = new AbortController();
      const { signal } = controller;
      current.current = controller;
      setPlayingId(id);
      setLastId(id);
      void playKioskAnswer(
        () => kioskAnswerSound(reply.key, language, signal),
        playSound,
        signal,
      ).then((read) => {
        if (signal.aborted) return;
        current.current = null;
        setPlayingId(null);
        if (!read) speakInBrowser(id, reply.text, language);
      });
    },
    [speakInBrowser, stop],
  );

  const speakingId = playingId ?? browser.speakingId;
  const problem =
    browser.problem !== null && browser.problem.id === lastId
      ? browser.problem.message
      : null;
  return useMemo(
    () => ({ speakingId, problem, speak, stop }),
    [speakingId, problem, speak, stop],
  );
};
