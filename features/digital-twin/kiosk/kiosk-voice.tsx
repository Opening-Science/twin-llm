"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { prepareCrisisCheck } from "@/features/compare/prepare-crisis-check";
import { PushToTalk } from "@/features/compare/push-to-talk";
import { defaultVoiceLanguage } from "@/features/compare/push-to-talk-model";
import { helpLabels } from "@/infrastructure/crisis-help";
import {
  SPEECH_FAILURE_MESSAGES,
  type SpeechLanguage,
} from "@/infrastructure/speech/contract";
import { encodeWav } from "@/infrastructure/speech/wav";
import { WAKE_WORD_SOURCE, type WakeWordId } from "@/packages/wake-word/manifest";

import type { HelpUp, KioskReply } from "./kiosk-answer";
import {
  KIOSK_CLOSE_HELP,
  KIOSK_VOICE_HINT,
  KIOSK_WAKE_ASK,
  KIOSK_WAKE_NOTE,
  kioskHeard,
  kioskWakePill,
  type WakePhase,
} from "./kiosk-copy";
import { type KioskHeard, transcribeOnKiosk } from "./kiosk-speech-client";
import { KIOSK_HOLD_MS } from "./kiosk-speech-limits";
import { startWakeWord, type WakeWordEvents, withoutWakePhrase } from "./kiosk-wake-word";
import { useKioskPlayer } from "./use-kiosk-player";

/**
 * Push to talk on the kiosk (#616, part 1): the chat's microphone button,
 * drawn large under the twin. Hold it, or hold M, speak, let go; the speech
 * service on this machine writes the words down and the kiosk shows them.
 * Speaking keeps a visit going like a press does. A named organ turns the
 * twin to it (part 2, `kiosk-words.ts`); the screen does the turning. The
 * screen's answer is shown under the words and read aloud with a voice on
 * this machine (part 3, `kiosk-answer.ts`): the local voice set up there
 * first, the browser's own otherwise (`use-kiosk-player.ts`); a new hold stops
 * it. All of it goes through the kiosk's own speech routes, which need no
 * sign-in (`kiosk-speech-client.ts`); a hold ends by itself before their limit.
 *
 * With a wake word set for the machine (part 4, `kiosk-wake-word.ts`), the
 * phrase works like a hold: the question after it is written down and
 * answered the same way, and the kiosk says always that it listens.
 *
 * A call for help gets where to call instead of an answer. It stands larger and
 * longer, the twin stays where it is, and the words are not repeated on the
 * screen: others in the room can read it. While it is up, a new danger is read
 * together with it, and any other question leaves it there (`urgentHelp`).
 *
 * The language starts from the browser's and is kept in memory only: the
 * screen mounts this afresh for each visit, so the next person starts clean.
 */

/** The kiosk's hold key, for a desk test or a USB button that sends a key. */
export const KIOSK_HOLD_KEY = "m";

/** How long, in the attract loop, a question and its answer stay after it was read. */
export const KIOSK_HEARD_HOLD_MS = 20_000;
/** The same for a call for help: time to read the numbers and to dial one. */
export const KIOSK_HELP_HOLD_MS = 120_000;

/** How often help on the screen counts as activity. */
const KIOSK_HELP_ACTIVITY_MS = 10_000;

export type WakeWord = Readonly<{
  /** Whether it is listening for its phrase now. */
  listening: boolean;
  phrase: string;
  /** Hands the events to the visit on screen; returns a function that takes them back. */
  subscribe: (events: WakeWordEvents) => () => void;
}>;

/**
 * The wake word for the whole screen: started once while voice is on, so a
 * new visit neither reloads the models nor reopens the microphone. Null when
 * the machine sets none.
 */
export const useWakeWord = (
  id: WakeWordId | null,
  phrase: string,
  voiceOn: boolean,
): WakeWord | null => {
  const [listening, setListening] = useState(false);
  const handlers = useRef<WakeWordEvents | null>(null);
  useEffect(() => {
    if (id === null || !voiceOn) return;
    let stop: (() => void) | null = null;
    let live = true;
    startWakeWord(id, {
      onWake: () => handlers.current?.onWake() ?? false,
      onQuestion: (audio) => handlers.current?.onQuestion(audio),
    }).then(
      (stopListening) => {
        if (live) {
          stop = stopListening;
          setListening(true);
        } else stopListening();
      },
      (error: unknown) => console.error("The kiosk's wake word could not start", error),
    );
    return () => {
      live = false;
      stop?.();
      setListening(false);
    };
  }, [id, voiceOn]);
  const subscribe = useCallback((events: WakeWordEvents) => {
    handlers.current = events;
    return () => {
      if (handlers.current === events) handlers.current = null;
    };
  }, []);
  return useMemo(
    () => (id === null ? null : { listening, phrase, subscribe }),
    [id, listening, phrase, subscribe],
  );
};

/** Where to call, whose numbers they are, and how the next person goes on. */
export const KioskHelp = ({
  text,
  language,
}: Readonly<{ text: string; language: SpeechLanguage }>) => (
  <div className="kiosk-urgent" role="alert" lang={language}>
    <p>{text}</p>
    <p className="kiosk-urgent-note">{helpLabels(language).swissNumbers}</p>
    <p className="kiosk-urgent-note">{KIOSK_CLOSE_HELP[language]}</p>
  </div>
);

export const KioskVoice = ({
  moment,
  onActivity,
  onHeard,
  answerFor,
  wakeWord = null,
  onEngaged,
  onHelp,
  helpClosed = 0,
}: Readonly<{
  /** The beat on screen (null in the attract loop): a new one clears what was heard. */
  moment: number | null;
  onActivity: () => void;
  /** What was written down, for the screen to turn the twin. */
  onHeard?: (text: string) => void;
  /**
   * The answer to what was heard, in the language picked; read aloud. It is
   * given the help on screen, and is null when that stays as it is.
   */
  answerFor?: (
    text: string,
    language: SpeechLanguage,
    up: HelpUp | null,
  ) => KioskReply | null;
  /** The screen's wake word, when the machine sets one. */
  wakeWord?: WakeWord | null;
  /** Whether voice has the screen now (a question, an answer), so the start call can step back. */
  onEngaged?: (engaged: boolean) => void;
  /** The language help is on screen in, or null, so the screen's next press only closes it. */
  onHelp?: (language: SpeechLanguage | null) => void;
  /** How many presses have closed help: one more takes it down here. */
  helpClosed?: number;
}>) => {
  const [language, setLanguage] = useState<SpeechLanguage>(() =>
    defaultVoiceLanguage(navigator.languages),
  );
  const [heard, setHeard] = useState<Readonly<{
    text: string;
    answer: string | null;
    /** The help this is, or null for an answer. Gone with it: nothing is kept elsewhere. */
    help: HelpUp | null;
    /** When it was asked: help goes two minutes after the last sentence that named a danger. */
    since: number;
    /** The language it was answered in, whatever is picked afterwards. */
    language: SpeechLanguage;
  }> | null>(null);
  const [turn, setTurn] = useState(0);
  const player = useKioskPlayer();
  const { stop } = player;
  // A press moves the twin on, so what was heard (and the organ it named) goes.
  const [shownMoment, setShownMoment] = useState(moment);
  if (shownMoment !== moment) {
    setShownMoment(moment);
    setHeard(null);
  }
  const [shownClosed, setShownClosed] = useState(helpClosed);
  if (shownClosed !== helpClosed) {
    setShownClosed(helpClosed);
    setHeard(null);
  }
  // The twin moved on or the help was closed, so what is being read stops too.
  useEffect(() => stop, [moment, helpClosed, stop]);

  /** A question written down, by a hold or after the wake word. */
  const answerHeard = (next: KioskHeard) => {
    onActivity();
    const answer = answerFor?.(next.text, language, heard?.help ?? null);
    // Help is up and no danger was named: it stays, for the time it had left.
    if (answer === null) return;
    const id = `kiosk:${turn + 1}`;
    setTurn(turn + 1);
    const help = answer?.help ?? null;
    setHeard({
      text: next.text,
      answer: answer?.text ?? null,
      help,
      since: Date.now(),
      language,
    });
    if (help === null) onHeard?.(next.text);
    if (answer !== undefined) player.speak(id, answer, language);
  };

  // The first use of the help check's patterns is slow, so it is done early.
  useEffect(() => prepareCrisisCheck(), []);

  // After the wake word: listening for the question, then writing it down.
  const [wakePhase, setWakePhase] = useState<WakePhase>("idle");
  const [wakeProblem, setWakeProblem] = useState<string | null>(null);
  const latest = useRef({ answerHeard, language, speaking: player.speakingId !== null });
  useEffect(() => {
    latest.current = { answerHeard, language, speaking: player.speakingId !== null };
  });
  useEffect(() => {
    if (wakeWord === null) return;
    // A question still being written down when the visit ends is dropped: the
    // next visitor must not hear the last one's answer.
    let live = true;
    const unsubscribe = wakeWord.subscribe({
      onWake: () => {
        // The kiosk's own voice reading an answer is not a visitor.
        if (latest.current.speaking) return false;
        setWakeProblem(null);
        setWakePhase("listening");
        onActivity();
        return true;
      },
      onQuestion: (audio) => {
        setWakePhase("writing");
        void transcribeOnKiosk(encodeWav(audio), latest.current.language).then(
          (result) => {
            if (!live) return;
            setWakePhase("idle");
            if (result.ok) {
              latest.current.answerHeard({
                ...result.heard,
                text: withoutWakePhrase(result.heard.text, wakeWord.phrase),
              });
            } else setWakeProblem(result.message);
          },
          () => {
            if (!live) return;
            setWakePhase("idle");
            setWakeProblem(SPEECH_FAILURE_MESSAGES.SPEECH_FAILED);
          },
        );
      },
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [wakeWord, onActivity]);

  const speaking = player.speakingId !== null;
  const urgent = heard !== null && heard.help !== null;
  const engaged =
    wakePhase !== "idle" || heard !== null || wakeProblem !== null || speaking;
  useEffect(() => {
    onEngaged?.(engaged);
  }, [engaged, onEngaged]);
  useEffect(() => () => onEngaged?.(false), [onEngaged]);
  const helpLanguage = urgent ? heard.language : null;
  useEffect(() => onHelp?.(helpLanguage), [helpLanguage, onHelp]);
  useEffect(() => () => onHelp?.(null), [onHelp]);
  // In the attract loop nothing moves the twin on, so what was heard steps
  // back by itself once the answer has been read, and the call comes back.
  // Help has its own time, below.
  useEffect(() => {
    if (moment !== null || wakePhase !== "idle" || speaking) return;
    if ((heard === null || urgent) && wakeProblem === null) return;
    const timer = setTimeout(() => {
      if (!urgent) setHeard(null);
      setWakeProblem(null);
    }, KIOSK_HEARD_HOLD_MS);
    return () => clearTimeout(timer);
  }, [moment, wakePhase, speaking, heard, urgent, wakeProblem]);
  // Help goes two minutes after the last sentence that named a danger, whatever
  // else was asked. A day ends after a minute with no press, so until then help
  // counts as activity.
  const helpSince = urgent ? heard.since : null;
  useEffect(() => {
    if (helpSince === null) return;
    const active = setInterval(onActivity, KIOSK_HELP_ACTIVITY_MS);
    const end = setTimeout(
      () => setHeard(null),
      Math.max(0, helpSince + KIOSK_HELP_HOLD_MS - Date.now()),
    );
    return () => {
      clearInterval(active);
      clearTimeout(end);
    };
  }, [helpSince, onActivity]);

  return (
    <div className="kiosk-voice">
      {wakeWord?.listening ? (
        <div className="kiosk-wake">
          <p className="kiosk-wake-pill" data-phase={wakePhase} aria-live="polite">
            <span className="kiosk-wake-dot" aria-hidden="true" />
            {kioskWakePill(wakeWord.phrase, wakePhase)}
          </p>
          <p className="kiosk-wake-note">{KIOSK_WAKE_NOTE}</p>
          <p className="kiosk-wake-credit">{WAKE_WORD_SOURCE.screenCredit}</p>
        </div>
      ) : null}
      {wakePhase === "writing" || (wakePhase === "idle" && urgent) ? null : (
        <p className="kiosk-heard" aria-live="polite">
          {wakePhase === "listening"
            ? KIOSK_WAKE_ASK
            : heard === null
              ? KIOSK_VOICE_HINT
              : kioskHeard(heard.text)}
        </p>
      )}
      {wakePhase === "idle" && heard?.answer ? (
        urgent ? (
          // Asked again, it is announced again.
          <KioskHelp key={heard.since} text={heard.answer} language={heard.language} />
        ) : (
          <p className="kiosk-heard-shows" lang={heard.language}>
            {heard.answer}
          </p>
        )
      ) : null}
      {wakeProblem ? <p className="kiosk-heard-shows">{wakeProblem}</p> : null}
      {player.problem ? <p className="kiosk-heard-shows">{player.problem}</p> : null}
      <PushToTalk
        language={language}
        disabled={false}
        onLanguage={setLanguage}
        onListen={() => {
          stop();
          onActivity();
        }}
        transcribe={transcribeOnKiosk}
        limitMs={KIOSK_HOLD_MS}
        // The newest one: the help on screen may have gone while this was written down.
        onHeard={(next) => latest.current.answerHeard(next)}
        holdKey={KIOSK_HOLD_KEY}
      />
    </div>
  );
};
