import type { Translated } from "@/infrastructure/locale/locale";
import type { MainPage } from "@/infrastructure/site-pages";

import type { DayGroupLabel } from "./day-groups";
import type { CornerKey } from "./corner-menu";

/**
 * The shell's own words in English and German. TwinLLM is a name and stays
 * as it is. The keys of `days` are the groups `groupByDay` returns, so a
 * group is translated where it is shown and never stored translated.
 */

export type ShellCopy = Readonly<{
  pagesLabel: string;
  /** The four main pages, the same words as on the iPhone and Android. */
  mainPages: Readonly<Record<MainPage, string>>;
  menu: string;
  /** The corner menu's links, and the heading over its second part. */
  corner: Readonly<Record<CornerKey, string>>;
  research: string;
  /** Read after a link that opens a new tab. */
  newTab: string;
  askLabel: string;
  ask: Readonly<Record<"skills" | "agents" | "tasks", string>>;
  yourThreads: string;
  newThread: string;
  untitledThread: string;
  locked: string;
  empty: string;
  signIn: string;
  days: Readonly<Record<DayGroupLabel, string>>;
  hideThreads: string;
  openMenu: string;
  closeMenu: string;
  closeThreads: string;
  skipToContent: string;
  /** `count` already formatted; `one` says whether it is exactly one. */
  models: (count: string, one: boolean) => string;
}>;

export const SHELL_COPY: Translated<ShellCopy> = {
  en: {
    pagesLabel: "Main pages",
    mainPages: { today: "Today", body: "Body", ask: "Ask", health: "Health" },
    menu: "Menu",
    corner: {
      settings: "Settings",
      privacy: "Privacy",
      memory: "Memory",
      docs: "Docs",
      start: "Get started",
      models: "Models",
      lab: "Lab",
      cohort: "Synthetic cohort",
      kiosk: "Kiosk",
      generator: "Patient generator",
    },
    research: "Research",
    newTab: ", opens in a new tab",
    askLabel: "For your chats",
    ask: { skills: "Skills", agents: "Agents", tasks: "Tasks" },
    yourThreads: "Your threads",
    newThread: "New",
    untitledThread: "Thread",
    locked: "Locked. Unlock to see your threads.",
    empty: "No threads yet. Your first prompt starts one.",
    signIn: "Sign in to keep your threads and come back to them.",
    days: { Today: "Today", "This week": "This week", Earlier: "Earlier" },
    hideThreads: "Hide your threads",
    openMenu: "Open the menu",
    closeMenu: "Close the menu",
    closeThreads: "Close your threads",
    skipToContent: "Skip to content",
    models: (count, one) => `${count} ${one ? "model" : "models"}`,
  },
  de: {
    pagesLabel: "Hauptseiten",
    mainPages: {
      today: "Heute",
      body: "Körper",
      ask: "Fragen",
      health: "Gesundheit",
    },
    menu: "Menü",
    corner: {
      settings: "Einstellungen",
      privacy: "Datenschutz",
      memory: "Notizen",
      docs: "Doku",
      start: "Erste Schritte",
      models: "Modelle",
      lab: "Labor",
      cohort: "Synthetische Kohorte",
      kiosk: "Kiosk",
      generator: "Patientengenerator",
    },
    research: "Forschung",
    newTab: ", öffnet einen neuen Tab",
    askLabel: "Für deine Unterhaltungen",
    ask: { skills: "Skills", agents: "Agenten", tasks: "Aufgaben" },
    yourThreads: "Unterhaltungen",
    newThread: "Neu",
    untitledThread: "Unterhaltung",
    locked: "Gesperrt. Entsperre, um deine Unterhaltungen zu sehen.",
    empty: "Noch keine Unterhaltungen. Deine erste Frage beginnt eine.",
    signIn: "Melde dich an, um deine Unterhaltungen zu behalten und später fortzusetzen.",
    days: { Today: "Heute", "This week": "Diese Woche", Earlier: "Früher" },
    hideThreads: "Unterhaltungen ausblenden",
    openMenu: "Menü öffnen",
    closeMenu: "Menü schließen",
    closeThreads: "Unterhaltungen schließen",
    skipToContent: "Zum Inhalt springen",
    models: (count, one) => `${count} ${one ? "Modell" : "Modelle"}`,
  },
};
