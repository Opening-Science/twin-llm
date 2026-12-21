"use client";

import { useEffect, useState } from "react";

import { PushToTalk } from "@/features/compare/push-to-talk";
import { defaultVoiceLanguage } from "@/features/compare/push-to-talk-model";
import { readVoiceOn } from "@/features/compare/voice-context";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";

import { useSpeechPlayer } from "@/infrastructure/speech/use-speech-player";

import { KIOSK_VOICE_HINT, kioskHeard } from "./kiosk-copy";

/**
 * Push to talk on the kiosk (#616, part 1): the chat's microphone button,
 * drawn large under the twin. Hold it, or hold M, speak, let go; the speech
 * service on this machine writes the words down and the kiosk shows them.
 * Speaking keeps a visit going like a press does. A named organ turns the
 * twin to it (part 2, `kiosk-words.ts`); the screen does the turning. The
 * screen's answer is shown under the words and read aloud with a voice on
 * this machine (part 3, `kiosk-answer.ts`); a new hold stops it.
 *
 * The language starts from the browser's and is kept in memory only: the
 * screen mounts this afresh for each visit, so the next person starts clean.
 */

/** The kiosk's hold key, for a desk test or a USB button that sends a key. */
export const KIOSK_HOLD_KEY = "m";

/** Whether voice is set up on this machine; off until the server says so. */
export const useVoiceOn = (): boolean => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void readVoiceOn().then((answer) => {
      if (live) setOn(answer);
    });
    return () => {
      live = false;
    };
  }, []);
  return on;
};

export const KioskVoice = ({
  moment,
  onActivity,
  onHeard,
  answerFor,
}: Readonly<{
  /** The beat on screen (null in the attract loop): a new one clears what was heard. */
  moment: number | null;
  onActivity: () => void;
  /** What was written down, for the screen to turn the twin. */
  onHeard?: (text: string) => void;
  /** The answer to what was heard, in the language picked; read aloud. */
  answerFor?: (text: string, language: SpeechLanguage) => string;
}>) => {
  const [language, setLanguage] = useState<SpeechLanguage>(() =>
    defaultVoiceLanguage(navigator.languages),
  );
  const [heard, setHeard] = useState<Readonly<{
    text: string;
    answer: string | null;
  }> | null>(null);
  const [turn, setTurn] = useState(0);
  const player = useSpeechPlayer();
  const { stop } = player;
  // A press moves the twin on, so what was heard (and the organ it named) goes.
  const [shownMoment, setShownMoment] = useState(moment);
  if (shownMoment !== moment) {
    setShownMoment(moment);
    setHeard(null);
  }
  // The twin moved on, so the answer being read for the last beat stops too.
  useEffect(() => stop, [moment, stop]);

  return (
    <div className="kiosk-voice">
      <p className="kiosk-heard" aria-live="polite">
        {heard === null ? KIOSK_VOICE_HINT : kioskHeard(heard.text)}
      </p>
      {heard?.answer ? (
        <p className="kiosk-heard-shows" lang={language}>
          {heard.answer}
        </p>
      ) : null}
      {player.problem ? (
        <p className="kiosk-heard-shows">{player.problem.message}</p>
      ) : null}
      <PushToTalk
        language={language}
        disabled={false}
        onLanguage={setLanguage}
        onListen={() => {
          stop();
          onActivity();
        }}
        onHeard={(next) => {
          const answer = answerFor?.(next.text, language) ?? null;
          const id = `kiosk:${turn + 1}`;
          setTurn(turn + 1);
          setHeard({ text: next.text, answer });
          onActivity();
          onHeard?.(next.text);
          if (answer !== null) player.speak(id, answer, language);
        }}
        holdKey={KIOSK_HOLD_KEY}
      />
    </div>
  );
};
