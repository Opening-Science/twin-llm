"use client";

import { useEffect, useRef } from "react";

import type { HelpKind } from "@/infrastructure/crisis-check";
import {
  HELP_COPY,
  helpSentence,
  notKeptNote,
  SWISS_NUMBERS_NOTE,
} from "@/infrastructure/crisis-help";

import { useVoice } from "./voice-context";

/**
 * Where help is, shown in place of an answer when someone may be in danger
 * (docs/crisis-check.md). No setting hides it, and it has no close button and
 * no "Try again". Each number is a link that calls it on a phone.
 */
export const HelpBody = ({ kind }: Readonly<{ kind: HelpKind }>) => {
  const copy = HELP_COPY[kind];
  return (
    <div role="alert" className="flex flex-col gap-3 text-[15px] leading-relaxed">
      <p className="text-base font-semibold">{copy.heading}</p>
      <p>{copy.text}</p>
      <ul className="flex flex-col gap-2">
        {copy.lines.map((line) => (
          <li key={line.number} className="flex items-center gap-3">
            <a
              href={`tel:${line.number}`}
              aria-label={`Call ${line.number}, ${line.who}`}
              className="border-border hover:bg-muted focus-visible:outline-ring inline-flex min-h-11 min-w-16 items-center justify-center rounded-md border text-lg font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {line.number}
            </a>
            <span>{line.who}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-sm">{SWISS_NUMBERS_NOTE}</p>
    </div>
  );
};

/**
 * The same on its own card, for a question that was stopped before it was
 * sent. It comes into view when it appears, and is read aloud when the
 * question was asked aloud. The words are English, so the voice is too.
 */
export const HelpCard = ({
  kind,
  aloud,
}: Readonly<{ kind: HelpKind; aloud: boolean }>) => {
  const card = useRef<HTMLElement>(null);
  const { on, player } = useVoice();
  const speak = player.speak;
  useEffect(() => {
    card.current?.scrollIntoView({ block: "center" });
  }, []);
  useEffect(() => {
    if (on && aloud) speak("help", helpSentence(kind), "en");
  }, [on, aloud, kind, speak]);
  return (
    <section ref={card} aria-label="Where to get help" className="surface p-5">
      <HelpBody kind={kind} />
      <p className="text-muted-foreground mt-3 text-sm">{notKeptNote(kind)}</p>
    </section>
  );
};
