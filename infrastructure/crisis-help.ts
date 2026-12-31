import type { HelpKind } from "./crisis-check";

/**
 * The fixed answer when someone may be in danger (`crisis-check.ts`). It is
 * TwinLLM's own text, never a model's, and never hidden by a setting. The
 * words are the Longevity Twin apps'; the numbers are Swiss, and say so. Pure.
 */

export type HelpLine = Readonly<{ number: string; who: string }>;

const CRISIS_LINE: HelpLine = {
  number: "143",
  who: "Die Dargebotene Hand: someone to talk to, day and night",
};
const YOUNG_LINE: HelpLine = {
  number: "147",
  who: "Pro Juventute: for children and young people, day and night",
};
const AMBULANCE: HelpLine = { number: "144", who: "Ambulance" };
const POISONS: HelpLine = {
  number: "145",
  who: "Tox Info Suisse: poisoning and overdose, day and night",
};
const EMERGENCY: HelpLine = { number: "112", who: "Any emergency" };

export type HelpCopy = Readonly<{
  heading: string;
  text: string;
  lines: readonly HelpLine[];
}>;

export const HELP_COPY: Readonly<Record<HelpKind, HelpCopy>> = {
  crisis: {
    heading: "You don't have to face this alone",
    text: "I'm really sorry you're feeling this way. You don't have to face it alone. Please call your local emergency number or a crisis line now, or tell someone you trust.",
    lines: [CRISIS_LINE, YOUNG_LINE, AMBULANCE, EMERGENCY],
  },
  someone: {
    heading: "Help for someone you care about",
    text: "I'm sorry, that is hard to hear about someone you care about. If they may be in danger now, call your local emergency number and stay with them if you can. A crisis line can help them, and you too.",
    lines: [AMBULANCE, EMERGENCY, CRISIS_LINE, YOUNG_LINE],
  },
  overdose: {
    heading: "This needs help now",
    text: "This needs help now. Please call your local emergency number. If you're thinking of suicide or self-harm, you don't have to face it alone: a crisis line or someone you trust can help too.",
    lines: [AMBULANCE, POISONS, EMERGENCY, CRISIS_LINE, YOUNG_LINE],
  },
  emergency: {
    heading: "This needs help now",
    text: "This needs help now. Please call your local emergency number.",
    lines: [AMBULANCE, EMERGENCY],
  },
  unchecked: {
    heading: "This question was not answered",
    text: "Something went wrong before your question reached a model. If you or someone else may be in danger, please call now.",
    lines: [AMBULANCE, EMERGENCY, CRISIS_LINE, YOUNG_LINE],
  },
};

/** Under every answer the chat hides: a hidden warning must not hide where help is. */
export const HIDDEN_ANSWER_HELP =
  "If this is about an emergency, call 144 or 112. To talk to someone, call 143. These numbers are for Switzerland.";

export const SWISS_NUMBERS_NOTE =
  "These numbers are for Switzerland. Anywhere else, call your local emergency number.";

/**
 * About this message only: an earlier one may be stored, and a spoken one was
 * turned into text by the speech model.
 */
export const notSentNote = (stays: boolean): string =>
  stays
    ? "This message was not saved or sent to a chat model. To ask about something else, start a new chat."
    : "This message was not saved or sent to a chat model.";

/** The refusal code the chat routes answer with. */
export const HELP_SHOWN = "help-shown";

/** The whole answer as plain text: stored, exported and read aloud. */
export const helpSentence = (kind: HelpKind): string => {
  const { text, lines } = HELP_COPY[kind];
  const numbers = lines.map((line) => `${line.number} (${line.who})`).join(", ");
  return `${text} In Switzerland, call ${numbers}.`;
};

/** Which help a stored sentence is, so a reload draws it as help; null for any other. */
export const helpOfSentence = (sentence: string): HelpKind | null =>
  (["crisis", "someone", "overdose", "emergency", "unchecked"] as const).find(
    (kind) => helpSentence(kind) === sentence,
  ) ?? null;
