"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from "react";

import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import { type WakeWordId } from "@/packages/wake-word/manifest";
import { type KioskDay } from "@/packages/query-tools/kiosk-day";
import { type DayReading } from "@/packages/query-tools/day-beats";
import { type MockNight } from "@/packages/query-tools/mock-night";

import { subscribeNever, useWebglAvailable } from "../scan-scene";
import { KioskBeatCard } from "./kiosk-beat";
import {
  KIOSK_ATTRACT,
  KIOSK_ATTRACT_NOTE,
  KIOSK_CLOSE_HELP,
  KIOSK_FOOTER,
  KIOSK_NEEDS_WEBGL,
  KIOSK_NEXT,
  KIOSK_START,
  KIOSK_SUBTITLE,
  KIOSK_TITLE,
  kioskHintText,
} from "./kiosk-copy";
import { KioskAnatomyCredit, KioskBodyCredit } from "./kiosk-credits";
import { type BeatFocus, beatFocus } from "../day/kiosk/beat-focus";
import { kioskHint } from "./kiosk-hint";
import { KIOSK_START_STATE, kioskState, type KioskStateEvent } from "./kiosk-session";
import { type KioskInput, keyboardTrigger, type KioskTrigger } from "./kiosk-trigger";
import { NOTHING_SHOWN, type TwinShown } from "./twin-shown";
import { KioskVoice, useWakeWord } from "./kiosk-voice";
import { spokenFocus, spokenFocusId } from "./kiosk-words";
import { type HelpUp, kioskReply } from "./kiosk-answer";

const KioskTwin = dynamic(() => import("./kiosk-twin").then((mod) => mod.KioskTwin), {
  ssr: false,
});

/** How often the idle clock is read while a day plays. */
const TICK_MS = 1000;

const DEFAULT_TRIGGERS: readonly KioskTrigger[] = [keyboardTrigger];

/**
 * The kiosk: one portrait screen, the twin standing full length in the
 * middle, the title above and the research line below. Built for an 85-inch
 * portrait panel (1080 × 1920 and up); on a landscape screen the body stands
 * on the left and the beat beside it (globals.css).
 *
 * Nobody there: the attract loop. The plain body turns on the dark stage
 * and the screen asks for a press. Like Your Twin there are two views only,
 * Body and Organs: a press (anywhere on the screen, or from a trigger such
 * as the keyboard) sweeps to the organs and starts one day in the kiosk-day
 * shape (`docs/kiosk-day.md`), built on the server; each press goes on a
 * beat, drawn as one chart-kit card, and the twin lights the beat's organ. The last beat, or a minute with no press, goes back to the
 * attract loop with nothing of the visit kept (`kiosk-session.ts`). The
 * screen draws what the day says and computes nothing.
 *
 * When voice is set up on the machine, a microphone under the twin takes
 * spoken questions (`kiosk-voice.tsx`), fresh for each visit. A named organ
 * turns the twin to it until the next press (`kiosk-words.ts`). While a call
 * for help has its help on screen, the next press only closes that.
 *
 * The kiosk is always dark, whatever the machine's setting: the pale body
 * reads against a dark room, and nobody at a kiosk picks a theme.
 */
export const KioskScreen = ({
  day,
  night = null,
  readings = [],
  triggers = DEFAULT_TRIGGERS,
  voice = false,
  wakeWord = null,
}: Readonly<{
  day: KioskDay;
  /** The illustrative night before the day, for the sleep beats' cards. */
  night?: MockNight | null;
  /** The illustrative readings behind the day, for the beat charts. */
  readings?: readonly DayReading[];
  triggers?: readonly KioskTrigger[];
  /** Whether the kiosk's own speech routes answer on this machine (docs/kiosk.md). */
  voice?: boolean;
  /** The wake word the machine sets (`KIOSK_WAKE_WORD`), or null for none. */
  wakeWord?: Readonly<{ id: WakeWordId; phrase: string }> | null;
}>) => {
  const webgl = useWebglAvailable();
  // The probe answers only after hydration; until then neither the twin nor the note shows.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const count = day.beats.length;
  const [{ session, help, closed }, dispatch] = useReducer(
    (state: typeof KIOSK_START_STATE, event: KioskStateEvent) =>
      kioskState(state, event, count),
    KIOSK_START_STATE,
  );
  const press = useCallback(() => dispatch({ type: "press", nowMs: Date.now() }), []);
  // Counts staff resets, so one pressed during the attract loop restarts the tour too.
  const [resets, setResets] = useState(0);
  const send = useCallback((input: KioskInput) => {
    if (input === "reset") {
      setResets((count) => count + 1);
      dispatch({ type: "reset" });
    } else dispatch({ type: input, nowMs: Date.now() });
  }, []);
  const playing = session.phase === "day";
  const index = playing ? session.beat : null;
  const beat = index === null ? undefined : day.beats[index];
  // One focus object per beat, so the twin turns only when the beat changes.
  const dayFocus = useMemo(() => (beat ? beatFocus(beat) : null), [beat]);

  useEffect(() => {
    const stops = triggers.map((trigger) => trigger(send));
    return () => stops.forEach((stop) => stop());
  }, [triggers, send]);

  // Only a playing day has a clock to watch; the attract loop needs none.
  // The same tick keeps the hint's countdown current.
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      dispatch({ type: "tick", nowMs: now });
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing]);
  const hint = kioskHint(session, count, nowMs);

  const wake = useWakeWord(wakeWord?.id ?? null, wakeWord?.phrase ?? "", voice);
  // Voice has the screen (a question, an answer): the attract call steps back.
  const [voiceEngaged, setVoiceEngaged] = useState(false);
  const voiceActivity = useCallback(
    () => dispatch({ type: "voice", nowMs: Date.now() }),
    [],
  );
  const showHelp = useCallback(
    (language: SpeechLanguage | null) => dispatch({ type: "help", language }),
    [],
  );
  // A new visit for the voice each time the kiosk goes back to the start, so
  // nothing said or picked there reaches the next person.
  const [visit, setVisit] = useState({ playing, resets, count: 0 });
  if (visit.resets !== resets || (visit.playing && !playing)) {
    setVisit({ playing, resets, count: visit.count + 1 });
  } else if (visit.playing !== playing) {
    setVisit({ ...visit, playing });
  }

  // A spoken organ holds the twin until the beat changes or the visit ends.
  // `turn` counts questions, so asking for the same organ again turns back to it.
  const [spoken, setSpoken] = useState<Readonly<{
    focus: BeatFocus;
    beat: number | null;
    visit: number;
    turn: number;
  }> | null>(null);
  const onHeard = useCallback(
    (text: string) => {
      const id = spokenFocusId(text);
      if (id === null) return;
      setSpoken((last) => {
        const turn = (last?.turn ?? 0) + 1;
        return { focus: spokenFocus(id, turn), beat: index, visit: visit.count, turn };
      });
    },
    [index, visit.count],
  );
  const beatTime = beat?.time ?? null;
  const answerFor = useCallback(
    (text: string, language: SpeechLanguage, up: HelpUp | null) =>
      kioskReply(text, language, { readings, night, beatTime }, up),
    [readings, night, beatTime],
  );
  const focus =
    spoken !== null && spoken.visit === visit.count && spoken.beat === index
      ? spoken.focus
      : dayFocus;

  // Back in the attract loop (or reset by staff), focus leaves whatever the
  // last visitor reached.
  useEffect(() => {
    if (playing) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [playing, resets]);

  // Each credit shows while its model is drawn (#1283).
  const [shown, setShown] = useState<TwinShown>(NOTHING_SHOWN);

  return (
    <div
      className="kiosk dark"
      data-phase={session.phase}
      data-voice={voiceEngaged ? "engaged" : undefined}
    >
      <header className="kiosk-head">
        <h1 className="kiosk-title">{KIOSK_TITLE}</h1>
        <p className="kiosk-subtitle">{KIOSK_SUBTITLE}</p>
      </header>
      <div className="kiosk-stage">
        {webgl ? (
          <>
            <KioskTwin focus={focus} onShown={setShown} />
            <KioskBodyCredit shown={shown} />
          </>
        ) : hydrated ? (
          <p className="kiosk-twin-note">{KIOSK_NEEDS_WEBGL}</p>
        ) : null}
        {/* After hydration: the microphone starts in the browser's own language. */}
        {voice && hydrated ? (
          <KioskVoice
            key={visit.count}
            moment={index}
            onActivity={voiceActivity}
            onHeard={onHeard}
            answerFor={answerFor}
            wakeWord={wake}
            onEngaged={setVoiceEngaged}
            onHelp={showHelp}
            helpClosed={closed}
          />
        ) : null}
      </div>
      <div className="kiosk-panel">
        {index !== null && focus ? (
          <KioskBeatCard
            day={day}
            index={index}
            focusLabel={focus.label}
            night={night}
            readings={readings}
            hint={
              // While help is up a press closes it, and the line under the help says so.
              hint && help === null ? (
                <p className="kiosk-hint" data-kind={hint.kind}>
                  {kioskHintText(hint)}
                </p>
              ) : null
            }
          />
        ) : (
          <div className="kiosk-attract" aria-hidden={voiceEngaged || undefined}>
            <p className="kiosk-attract-call">{KIOSK_ATTRACT}</p>
            <p className="kiosk-attract-note">{KIOSK_ATTRACT_NOTE}</p>
          </div>
        )}
      </div>
      <footer className="kiosk-foot">
        <KioskAnatomyCredit shown={shown} />
        <p>{KIOSK_FOOTER}</p>
      </footer>
      {/* The whole screen is the one control: a press starts the day or goes on, or closes the help. */}
      <button
        type="button"
        className="kiosk-press"
        aria-label={
          help !== null ? KIOSK_CLOSE_HELP[help] : playing ? KIOSK_NEXT : KIOSK_START
        }
        lang={help ?? undefined}
        onClick={press}
        // A long press on a touch panel opens no menu; the kiosk has nothing to offer there.
        onContextMenu={(event) => event.preventDefault()}
      />
    </div>
  );
};
