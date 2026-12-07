"use client";

import { useEffect } from "react";

import { forgetPersonalBrowserMemory } from "@/infrastructure/personal-browser-memory";

import { forgetWhenLocked } from "./lock-flow";

/**
 * Mounted by the shell on every personal page, whatever the sidebar does
 * (#1019). An idle lock happens on the server, so the first page drawn
 * locked forgets what the person's data shaped in this browser.
 */
export const ForgetWhenLocked = ({ unlocked }: Readonly<{ unlocked: boolean }>) => {
  useEffect(() => {
    forgetWhenLocked({ unlocked, forget: forgetPersonalBrowserMemory });
  }, [unlocked]);
  return null;
};
