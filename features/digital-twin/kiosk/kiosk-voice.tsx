"use client";

import { useEffect, useState } from "react";

import { PushToTalk } from "@/features/compare/push-to-talk";
import { defaultVoiceLanguage } from "@/features/compare/push-to-talk-model";
import { readVoiceOn } from "@/features/compare/voice-context";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";

import { KIOSK_VOICE_HINT, kioskHeard } from "./kiosk-copy";

/**
 * Push to talk on the kiosk (#616, part 1): the chat's microphone button,
 * drawn large under the twin. Hold it, or hold M, speak, let go; the speech
 * service on this machine writes the words down and the kiosk shows them.
 * Speaking keeps a visit going like a press does.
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

export const KioskVoice = ({ onActivity }: Readonly<{ onActivity: () => void }>) => {
  const [language, setLanguage] = useState<SpeechLanguage>(() =>
    defaultVoiceLanguage(navigator.languages),
  );
  const [heard, setHeard] = useState<string | null>(null);

  return (
    <div className="kiosk-voice">
      <p className="kiosk-heard" aria-live="polite">
        {heard === null ? KIOSK_VOICE_HINT : kioskHeard(heard)}
      </p>
      <PushToTalk
        language={language}
        disabled={false}
        onLanguage={setLanguage}
        onListen={onActivity}
        onHeard={(next) => {
          setHeard(next.text);
          onActivity();
        }}
        holdKey={KIOSK_HOLD_KEY}
      />
    </div>
  );
};
