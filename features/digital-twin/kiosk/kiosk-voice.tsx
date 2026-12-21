"use client";

import { useEffect, useState } from "react";

import { PushToTalk } from "@/features/compare/push-to-talk";
import { defaultVoiceLanguage } from "@/features/compare/push-to-talk-model";
import { readVoiceOn } from "@/features/compare/voice-context";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";

import { KIOSK_VOICE_HINT, KIOSK_VOICE_TRY, kioskHeard, kioskShows } from "./kiosk-copy";
import { spokenFocusId } from "./kiosk-words";
import { twinFocus } from "@/packages/anatomy/twin-focus";

/**
 * Push to talk on the kiosk (#616, part 1): the chat's microphone button,
 * drawn large under the twin. Hold it, or hold M, speak, let go; the speech
 * service on this machine writes the words down and the kiosk shows them.
 * Speaking keeps a visit going like a press does. A named organ turns the
 * twin to it (part 2, `kiosk-words.ts`); the screen does the turning.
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
}: Readonly<{
  /** The beat on screen (null in the attract loop): a new one clears what was heard. */
  moment: number | null;
  onActivity: () => void;
  /** What was written down, for the screen to turn the twin. */
  onHeard?: (text: string) => void;
}>) => {
  const [language, setLanguage] = useState<SpeechLanguage>(() =>
    defaultVoiceLanguage(navigator.languages),
  );
  const [heard, setHeard] = useState<string | null>(null);
  // A press moves the twin on, so what was heard (and the organ it named) goes.
  const [shownMoment, setShownMoment] = useState(moment);
  if (shownMoment !== moment) {
    setShownMoment(moment);
    setHeard(null);
  }
  const focusId = heard === null ? null : spokenFocusId(heard);

  return (
    <div className="kiosk-voice">
      <p className="kiosk-heard" aria-live="polite">
        {heard === null ? KIOSK_VOICE_HINT : kioskHeard(heard)}
      </p>
      {heard === null ? null : (
        <p className="kiosk-heard-shows">
          {focusId === null ? KIOSK_VOICE_TRY : kioskShows(twinFocus(focusId).label)}
        </p>
      )}
      <PushToTalk
        language={language}
        disabled={false}
        onLanguage={setLanguage}
        onListen={onActivity}
        onHeard={(next) => {
          setHeard(next.text);
          onActivity();
          onHeard?.(next.text);
        }}
        holdKey={KIOSK_HOLD_KEY}
      />
    </div>
  );
};
