"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import {
  SPEECH_FAILURE_MESSAGES,
  SPEECH_LANGUAGE_NAMES,
  type SpeechLanguage,
} from "@/infrastructure/speech/contract";
import { startRecording } from "@/infrastructure/speech/recorder";

import {
  type Hold,
  isHoldKey,
  MICROPHONE_LINES,
  pushToTalkLabel,
  type PushToTalkPhase,
  startHold,
} from "./push-to-talk-model";

/**
 * Push to talk on the prompt bar (#616): hold the microphone button, or hold
 * Space or Enter on it, speak, let go. The recording goes through `transcribe`
 * (a route of this app) and on to the speech sidecar on this machine; the
 * text comes back and is sent like a typed prompt. Beside it the language the
 * sidecar listens and speaks in, English or German. Shown only when voice is
 * set up. With `holdKey` that key held anywhere on the page works the button
 * too (the kiosk's M, for a desk test or a USB button).
 */

const MicIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="size-4"
  >
    <rect x="7" y="2.5" width="6" height="10" rx="3" />
    <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
  </svg>
);

export const PushToTalk = <Heard,>({
  language,
  disabled,
  transcribe,
  limitMs,
  onLanguage,
  onHeard,
  onListen,
  holdKey,
}: Readonly<{
  language: SpeechLanguage;
  disabled: boolean;
  onLanguage: (next: SpeechLanguage) => void;
  /** Turns the recording into text: the chat's route, or the kiosk's own. */
  transcribe: (
    wav: Uint8Array,
    language: SpeechLanguage,
  ) => Promise<
    Readonly<{ ok: true; heard: Heard }> | Readonly<{ ok: false; message: string }>
  >;
  /** The longest hold, where it is shorter than the sidecar's own limit. */
  limitMs?: number;
  onHeard: (heard: Heard) => void;
  /** Called as the microphone opens, so nothing the app is saying gets recorded. */
  onListen?: () => void;
  /** A key that, held anywhere on the page, holds the button. */
  holdKey?: string;
}>) => {
  const [phase, setPhase] = useState<PushToTalkPhase>("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const recording = useRef<Hold | null>(null);

  // Leaving mid-hold lets go of the microphone, and a recording still being
  // written down is dropped: whoever spoke is gone (on the kiosk, the next
  // visitor would hear their answer).
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      recording.current?.cancel();
      recording.current = null;
    };
  }, []);

  const begin = () => {
    if (disabled || recording.current !== null || phase === "writing") return;
    onListen?.();
    setProblem(null);
    setPhase("listening");
    recording.current = startHold(startRecording, () => void finish(), limitMs);
  };

  const finish = async () => {
    const hold = recording.current;
    if (hold === null) return;
    recording.current = null;
    hold.clearLimit();
    const started = await hold.pending;
    if (typeof started === "string") {
      setPhase("idle");
      setProblem(MICROPHONE_LINES[started]);
      return;
    }
    if (gone.current) {
      started.cancel();
      return;
    }
    const wav = await started.stop();
    if (gone.current) return;
    if (wav === null) {
      setPhase("idle");
      setProblem(SPEECH_FAILURE_MESSAGES.SPEECH_NOTHING_HEARD);
      return;
    }
    setPhase("writing");
    const result = await transcribe(wav, language);
    if (gone.current) return;
    setPhase("idle");
    if (result.ok) onHeard(result.heard);
    else setProblem(result.message);
  };

  // The hold key reads the latest begin and finish, so the listener is added once.
  const latest = useRef({ begin, finish });
  useEffect(() => {
    latest.current = { begin, finish };
  });
  useEffect(() => {
    if (holdKey === undefined) return;
    const down = (event: globalThis.KeyboardEvent) => {
      if (!isHoldKey(event, holdKey)) return;
      event.preventDefault();
      if (!event.repeat) latest.current.begin();
    };
    const up = (event: globalThis.KeyboardEvent) => {
      if (!isHoldKey(event, holdKey)) return;
      event.preventDefault();
      void latest.current.finish();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [holdKey]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) begin();
  };

  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    void finish();
  };

  const other: SpeechLanguage = language === "en" ? "de" : "en";
  const listening = phase === "listening";

  return (
    <span className="voice-control">
      <button
        type="button"
        className="voice-language"
        onClick={() => onLanguage(other)}
        disabled={disabled || phase !== "idle"}
        aria-label={`Voice language: ${SPEECH_LANGUAGE_NAMES[language]}. Switch to ${SPEECH_LANGUAGE_NAMES[other]}`}
      >
        {language.toUpperCase()}
      </button>
      <button
        type="button"
        className="voice-talk"
        data-listening={listening ? "" : undefined}
        aria-pressed={listening}
        aria-label={pushToTalkLabel(phase, language)}
        title={pushToTalkLabel(phase, language)}
        disabled={disabled || phase === "writing"}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          begin();
        }}
        onPointerUp={() => void finish()}
        onPointerCancel={() => void finish()}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={() => void finish()}
        onContextMenu={(event) => event.preventDefault()}
      >
        <MicIcon />
      </button>
      <span role="status" className="voice-status">
        {phase === "idle" ? (problem ?? "") : pushToTalkLabel(phase, language)}
      </span>
    </span>
  );
};
