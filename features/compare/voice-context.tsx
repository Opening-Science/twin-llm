"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import {
  type SpeechPlayer,
  useSpeechPlayer,
} from "@/infrastructure/speech/use-speech-player";

import { storedVoiceLanguage, storeVoiceLanguage } from "./push-to-talk-model";

/**
 * Voice on the chat screen (#616): whether the speech sidecar is set up, the
 * language picked for it, and the one player that reads answers aloud. Asked
 * once per screen; while it is off nothing about voice is drawn.
 */

export type Voice = Readonly<{
  on: boolean;
  language: SpeechLanguage;
  setLanguage: (next: SpeechLanguage) => void;
  player: SpeechPlayer;
}>;

const OFF_PLAYER: SpeechPlayer = {
  speakingId: null,
  problem: null,
  lastTimings: null,
  speak: () => undefined,
  stop: () => undefined,
};

const VoiceContext = createContext<Voice>({
  on: false,
  language: "en",
  setLanguage: () => undefined,
  player: OFF_PLAYER,
});

export const useVoice = (): Voice => useContext(VoiceContext);

type Status = Readonly<{ on: boolean; speaks: boolean }>;

const OFF: Status = { on: false, speaks: false };

/** What `/api/voice/status` answered; anything unexpected is off. */
export const voiceStatusOf = (body: unknown): Status => {
  if (typeof body !== "object" || body === null) return OFF;
  const on = "on" in body && body.on === true;
  return { on, speaks: on && "speaks" in body && body.speaks === true };
};

const readVoiceStatus = async (): Promise<Status> => {
  try {
    const response = await fetch("/api/voice/status");
    return response.ok ? voiceStatusOf(await response.json()) : OFF;
  } catch {
    return OFF;
  }
};

export const VoiceProvider = ({ children }: Readonly<{ children: ReactNode }>) => {
  const [{ on, speaks }, setStatus] = useState<Status>(OFF);
  const [language, setLanguageState] = useState<SpeechLanguage>("en");
  const player = useSpeechPlayer(speaks);

  useEffect(() => {
    let live = true;
    setLanguageState(storedVoiceLanguage());
    void readVoiceStatus().then((answer) => {
      if (live) setStatus(answer);
    });
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo<Voice>(
    () => ({
      on,
      language,
      setLanguage: (next) => {
        storeVoiceLanguage(next);
        setLanguageState(next);
      },
      player,
    }),
    [on, language, player],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
};
