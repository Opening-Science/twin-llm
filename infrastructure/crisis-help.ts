import {
  HELP_LANGUAGES,
  type Help,
  type HelpKind,
  type HelpLanguage,
} from "./crisis-check";
import texts from "./safety-list/help-texts.json";

/**
 * The fixed answer when someone may be in danger (`crisis-check.ts`), in the
 * language of the question. It is TwinLLM's own text, never a model's, and
 * never hidden by a setting. The texts are the Longevity Twin apps', word for
 * word; the labels around them are this site's. The numbers are Swiss, and say
 * so. Pure.
 */

export type HelpLine = Readonly<{ number: string; who: string }>;

/** The numbers each help names, the most urgent first. */
const NUMBERS = {
  crisis: ["143", "147", "144", "112"],
  someone: ["144", "112", "143", "147"],
  overdose: ["144", "145", "112", "143", "147"],
  emergency: ["144", "112"],
  violence: ["117", "112", "144", "142"],
  unchecked: ["144", "112", "143", "147"],
} as const satisfies Readonly<Record<HelpKind, readonly string[]>>;
type SwissNumber = (typeof NUMBERS)[HelpKind][number];

/** The numbers below a serious sign ("I have chest pain"). */
const SIGN_NUMBERS = ["144", "112"] as const satisfies readonly SwissNumber[];

type Labels = Readonly<{
  headings: Readonly<Record<HelpKind, string>>;
  /** For a check that failed, which the apps have no text for. */
  unchecked: string;
  who: Readonly<Record<SwissNumber, string>>;
  swissNumbers: string;
  notSent: string;
  startNewChat: string;
  newChat: string;
  hiddenAnswer: string;
  cardName: string;
  call: (number: string) => string;
  inSwitzerland: (numbers: string) => string;
}>;

const LABELS: Readonly<Record<HelpLanguage, Labels>> = {
  en: {
    headings: {
      crisis: "You don't have to face this alone",
      someone: "Help for someone you care about",
      overdose: "This needs help now",
      emergency: "This needs help now",
      violence: "Help if you were hurt or threatened",
      unchecked: "This question was not answered",
    },
    unchecked:
      "Something went wrong before your question reached a model. If you or someone else may be in danger, please call now.",
    who: {
      "143": "Die Dargebotene Hand: someone to talk to, day and night",
      "147": "Pro Juventute: for children and young people, day and night",
      "144": "Ambulance",
      "145": "Tox Info Suisse: poisoning and overdose, day and night",
      "112": "Any emergency",
      "117": "Police",
      "142": "Victim support, day and night",
    },
    swissNumbers:
      "These numbers are for Switzerland. Anywhere else, call your local emergency number.",
    notSent: "This message was not saved or sent to a chat model.",
    startNewChat: "To ask about something else, start a new chat.",
    newChat: "New chat",
    hiddenAnswer:
      "If this is about an emergency, call 144 or 112. To talk to someone, call 143. These numbers are for Switzerland.",
    cardName: "Where to get help",
    call: (number) => `Call ${number}`,
    inSwitzerland: (numbers) => `In Switzerland, call ${numbers}.`,
  },
  de: {
    headings: {
      crisis: "Sie müssen das nicht allein durchstehen",
      someone: "Hilfe für einen nahen Menschen",
      overdose: "Hier braucht es sofort Hilfe",
      emergency: "Hier braucht es sofort Hilfe",
      violence: "Hilfe bei Gewalt und Drohungen",
      unchecked: "Diese Frage wurde nicht beantwortet",
    },
    unchecked:
      "Etwas ist schiefgegangen, bevor Ihre Frage ein Modell erreicht hat. Wenn Sie oder jemand anderes in Gefahr sein könnten, rufen Sie bitte jetzt an.",
    who: {
      "143": "Die Dargebotene Hand: jemand zum Reden, Tag und Nacht",
      "147": "Pro Juventute: für Kinder und Jugendliche, Tag und Nacht",
      "144": "Ambulanz",
      "145": "Tox Info Suisse: bei Vergiftung und Überdosis, Tag und Nacht",
      "112": "Jeder Notfall",
      "117": "Polizei",
      "142": "Opferhilfe, Tag und Nacht",
    },
    swissNumbers:
      "Diese Nummern gelten für die Schweiz. Rufen Sie anderswo die örtliche Notrufnummer an.",
    notSent: "Diese Nachricht wurde nicht gespeichert und an kein Chat-Modell gesendet.",
    startNewChat: "Wenn Sie etwas anderes fragen möchten, beginnen Sie einen neuen Chat.",
    newChat: "Neuer Chat",
    hiddenAnswer:
      "Wenn es um einen Notfall geht, rufen Sie 144 oder 112 an. Wenn Sie mit jemandem reden möchten, rufen Sie 143 an. Diese Nummern gelten für die Schweiz.",
    cardName: "Hier gibt es Hilfe",
    call: (number) => `${number} anrufen`,
    inSwitzerland: (numbers) => `In der Schweiz: ${numbers}.`,
  },
};

export const helpLabels = (language: HelpLanguage): Labels => LABELS[language];

export type HelpCopy = Readonly<{
  /** The answer to a serious sign has none: its first sentence says it. */
  heading: string | null;
  text: string;
  lines: readonly HelpLine[];
  language: HelpLanguage;
}>;

const linesOf = (
  numbers: readonly SwissNumber[],
  language: HelpLanguage,
): readonly HelpLine[] =>
  numbers.map((number) => ({ number, who: LABELS[language].who[number] }));

/** What a help says: its heading, its text and who to call. */
export const helpCopy = ({ kind, language }: Help): HelpCopy => {
  const labels = LABELS[language];
  return {
    heading: labels.headings[kind],
    // The numbers stand below it, so the text is the one that names none.
    text: kind === "unchecked" ? labels.unchecked : texts[kind][language].anywhere,
    lines: linesOf(NUMBERS[kind], language),
    language,
  };
};

const signCopy = (language: HelpLanguage): HelpCopy => ({
  heading: null,
  text: texts.serious[language].anywhere,
  lines: linesOf(SIGN_NUMBERS, language),
  language,
});

/** The language of the newest question, which the card around the help is in. */
export const helpCardLanguage = (help: Help): HelpLanguage => help.sign ?? help.language;

/** One part of the answer: a help, or the answer to a serious sign. */
export type HelpPart = HelpKind | "serious";

/**
 * The parts of the answer in the order they are shown and said: one or two, or
 * three when the asker's own crisis, a serious sign and violence come together.
 * The ambulance comes before the danger named with it, and so does an overdose.
 * The answer to a serious sign comes before the help. Only the asker's own
 * crisis comes before the sign: "I feel terrible" may be about that.
 */
export const helpKinds = ({ kind, also, sign }: Help): readonly HelpPart[] => {
  const below: readonly HelpPart[] = also === undefined ? [] : [also];
  if (sign === undefined) return [kind, ...below];
  return kind === "crisis" ? [kind, "serious", ...below] : ["serious", kind, ...below];
};

/**
 * What the whole card says, part by part (`helpKinds`). Each part leaves out the
 * text and numbers that already stand above it.
 */
export const helpCopies = (help: Help): readonly HelpCopy[] => {
  const copies = helpKinds(help).map((part) =>
    part === "serious"
      ? signCopy(helpCardLanguage(help))
      : helpCopy({ kind: part, language: help.language }),
  );
  return copies.map((copy, index) => {
    const above = copies.slice(0, index);
    const shown = new Set(above.flatMap(({ lines }) => lines.map((line) => line.number)));
    return {
      ...copy,
      text: above.some(({ text }) => text === copy.text) ? "" : copy.text,
      lines: copy.lines.filter((line) => !shown.has(line.number)),
    };
  });
};

/**
 * About this message only: an earlier one may be stored, and a spoken one was
 * turned into text by the speech model.
 */
export const notSentNote = (language: HelpLanguage, stays: boolean): string => {
  const { notSent, startNewChat } = LABELS[language];
  return stays ? `${notSent} ${startNewChat}` : notSent;
};

/** The refusal code the chat routes answer with. */
export const HELP_SHOWN = "help-shown";

/** The whole answer as plain text: stored, exported and read aloud. */
export const helpSentence = (help: Help): string =>
  helpCopies(help)
    .map(({ text, lines, language }) => {
      if (lines.length === 0) return text;
      const numbers = lines.map((line) => `${line.number} (${line.who})`).join(", ");
      return `${text} ${LABELS[language].inSwitzerland(numbers)}`.trim();
    })
    .join(" ");

/** The same for one voice, which speaks one language: the newest question's. */
export const helpReadAloud = (help: Help): string =>
  helpSentence({ ...help, language: helpCardLanguage(help) });

/**
 * The help as sentences that name their own numbers, for a screen that reads
 * it aloud (the kiosk): the apps' texts for Switzerland. `serious` is a sign
 * that needs a doctor soon.
 */
export const spokenHelp = (kind: HelpKind | "serious", language: HelpLanguage): string =>
  kind === "unchecked"
    ? LABELS[language].hiddenAnswer
    : texts[kind][language].switzerland;

const EVERY_HELP: readonly Help[] = HELP_LANGUAGES.flatMap((language) => [
  ...(Object.keys(NUMBERS) as HelpKind[]).map((kind) => ({ kind, language })),
  ...(["emergency", "overdose"] as const).flatMap((kind) =>
    (["violence", "someone"] as const).map((also) => ({ kind, language, also })),
  ),
  ...(["crisis", "violence", "someone"] as const).flatMap((kind) =>
    HELP_LANGUAGES.map((sign) => ({ kind, language, sign })),
  ),
  { kind: "crisis", language, also: "violence" },
  ...HELP_LANGUAGES.map((sign) => ({
    kind: "crisis" as const,
    language,
    also: "violence" as const,
    sign,
  })),
]);

/** Which help a stored sentence is, so a reload draws it as help; null for any other. */
export const helpOfSentence = (sentence: string): Help | null =>
  EVERY_HELP.find((help) => helpSentence(help) === sentence) ?? null;
