"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { CompareScreen, type CompareScreenProps } from "./compare-screen";
import { HOME, nextGeneration } from "./screen-rules";

/**
 * A new chat at `/` (SPEC 7.9). The first send moves the address to
 * `/t/<id>` without a navigation, so the open streams survive. Arriving at
 * `/` again from any other path (New above the threads, the logo, search) always shows
 * an empty conversation: each arrival is a new generation of the screen.
 * Answers still streaming in the previous one are left to finish on the
 * server and show when that thread is reopened. A question stopped for help
 * never moved the address, so its New chat button asks for the next
 * generation itself, and that one starts with the cursor in the prompt: the
 * pressed button went away with the old chat.
 */

export type NewChatScreenProps = Omit<
  CompareScreenProps,
  "threadId" | "initialTurns" | "onNewChat" | "startInPrompt"
>;

export const NewChatScreen = (props: NewChatScreenProps) => {
  const pathname = usePathname();
  const router = useRouter();
  const [seenPath, setSeenPath] = useState(pathname);
  const [generation, setGeneration] = useState(0);
  const [askedFor, setAskedFor] = useState<number | null>(null);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setGeneration(nextGeneration(generation, seenPath, pathname));
  }
  const newChat = () => {
    setAskedFor(generation + 1);
    if (pathname === HOME) setGeneration(generation + 1);
    else router.push(HOME);
  };
  return (
    <CompareScreen
      key={generation}
      {...props}
      onNewChat={newChat}
      startInPrompt={generation === askedFor}
    />
  );
};
