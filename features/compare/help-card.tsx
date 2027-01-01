"use client";

import { useEffect, useRef } from "react";

import type { Help } from "@/infrastructure/crisis-check";
import {
  helpCardLanguage,
  helpLabels,
  notSentNote,
  helpReadAloud,
} from "@/infrastructure/crisis-help";
import { Button } from "@/infrastructure/ui-kit/button";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";

import { useVoice } from "./voice-context";

/**
 * The same on its own card, for a question that was stopped before it was
 * sent. It comes into view from its heading when it appears, below the top bar
 * (`scroll-mt-16`): on a phone it is taller than the screen. It is read aloud
 * when the question was asked aloud, in the language of that question. New
 * chat is a button here because the help stays: without it nothing else in
 * this chat can be asked.
 */
export const HelpCard = ({
  help,
  stays,
  aloud,
  onNewChat,
}: Readonly<{
  help: Help;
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
  const language = helpCardLanguage(help);
  const spoken = helpReadAloud(help);
  const labels = helpLabels(language);
  useEffect(() => {
    if (on && aloud) speak("help", spoken, language);
  }, [on, aloud, spoken, language, speak]);
  return (
    <section
      ref={card}
      aria-label={labels.cardName}
      lang={language}
      className="surface max-w-[35rem] scroll-mt-16 p-3"
    >
      <HelpBody help={help} />
      <p className="text-muted-foreground mt-3 text-sm">{notSentNote(language, stays)}</p>
      <Button variant="secondary" className="mt-3" onClick={onNewChat}>
        {labels.newChat}
      </Button>
    </section>
  );
};
