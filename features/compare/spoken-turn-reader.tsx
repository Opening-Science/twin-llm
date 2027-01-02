"use client";

import { useEffect, useRef } from "react";

import type { TurnState } from "./conversation";
import {
  type LastRead,
  readsNow,
  type SpokenAnswer,
  spokenAnswer,
  type SpokenTurn,
} from "./spoken-turn";
import { type UncheckedAnswers, wordsToSpeak } from "./unchecked-answers";
import { useVoice } from "./voice-context";

/**
 * Reads the answer to a spoken question aloud once it is finished (#616), in
 * the language it was asked in, once per spoken turn (and a help card that
 * comes later, in place of what is being read), and tells the screen
 * (`onAnswer`) so the twin can turn. Draws nothing.
 */
export const SpokenTurnReader = ({
  turns,
  spoken,
  uncheckedAnswers,
  onAnswer,
}: Readonly<{
  turns: readonly TurnState[];
  spoken: SpokenTurn | null;
  uncheckedAnswers: UncheckedAnswers;
  onAnswer?: (answer: SpokenAnswer) => void;
}>) => {
  const { on, player } = useVoice();
  const readFor = useRef<LastRead | null>(null);
  const found = spokenAnswer(turns, spoken, uncheckedAnswers);
  const answered = useRef(onAnswer);
  useEffect(() => {
    answered.current = onAnswer;
  }, [onAnswer]);
  const speak = player.speak;

  // `found` is new each render; what was read last keeps this to once.
  useEffect(() => {
    if (!on || spoken === null || found === null) return;
    if (!readsNow(found, spoken, readFor.current)) return;
    readFor.current = { index: spoken.index, help: found.help };
    speak(
      found.id,
      wordsToSpeak(found.text, found.unchecked, found.language),
      found.language,
    );
    answered.current?.(found);
  }, [on, spoken, found, speak]);

  return null;
};
