"use client";

import { useEffect, useRef } from "react";

import type { HelpKind } from "@/infrastructure/crisis-check";
import { helpSentence, notSentNote } from "@/infrastructure/crisis-help";
import { Button } from "@/infrastructure/ui-kit/button";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";

import { useVoice } from "./voice-context";

/**
 * The same on its own card, for a question that was stopped before it was
 * sent. It comes into view from its heading when it appears, below the top bar
 * (`scroll-mt-16`): on a phone it is taller than the screen. It is read aloud
 * when the question was asked aloud. The words are English, so the voice is too. New
 * chat is a button here because the help stays: without it nothing else in
 * this chat can be asked.
 */
export const HelpCard = ({
  kind,
  stays,
  aloud,
  onNewChat,
}: Readonly<{
  kind: HelpKind;
  stays: boolean;
  aloud: boolean;
  onNewChat: () => void;
}>) => {
  const card = useRef<HTMLElement>(null);
  const { on, player } = useVoice();
  const speak = player.speak;
  useEffect(() => {
    card.current?.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => {
    if (on && aloud) speak("help", helpSentence(kind), "en");
  }, [on, aloud, kind, speak]);
  return (
    <section
      ref={card}
      aria-label="Where to get help"
      className="surface max-w-[35rem] scroll-mt-16 p-3"
    >
      <HelpBody kind={kind} />
      <p className="text-muted-foreground mt-3 text-sm">{notSentNote(stays)}</p>
      <Button variant="secondary" className="mt-3" onClick={onNewChat}>
        New chat
      </Button>
    </section>
  );
};
