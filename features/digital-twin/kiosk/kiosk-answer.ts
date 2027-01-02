import { z } from "zod";

import {
  type Help,
  helpFor,
  helpNeeded,
  keptHelp,
  seriousSign,
  stayingHelp,
} from "@/infrastructure/crisis-check";
import { helpKinds, type HelpPart, spokenHelp } from "@/infrastructure/crisis-help";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import {
  TWIN_FOCUS_IDS,
  twinFocus,
  type TwinFocusId,
} from "@/packages/anatomy/twin-focus";
import { type DayReading } from "@/packages/query-tools/day-beats";
import { type MockNight } from "@/packages/query-tools/mock-night";

import { spokenFocusId, spokenWords } from "./kiosk-words";

/**
 * Voice on the kiosk, part 3 (#616): a short spoken answer from the kiosk's
 * own synthetic day, in the language picked. Fixed rules, no language
 * model, so it answers with no network: the heart rate or blood sugar at a
 * time named (or at the beat on screen, or over the whole day), the night's
 * sleep, or the organ named. A call for help comes before all of them and
 * gets where to call instead (`urgentHelp`). The figures are the day's illustrative
 * readings, and every answer with a figure says so. Pure.
 */

export type KioskAnswerSource = Readonly<{
  readings: readonly DayReading[];
  night: MockNight | null;
  /** The time of the beat on screen; null in the attract loop. */
  beatTime: string | null;
}>;

type Topic = "heart_rate" | "glucose" | "sleep";

const TOPIC_WORDS: Readonly<Record<Topic, readonly string[]>> = {
  sleep: ["sleep", "slept", "sleeping", "schlaf", "schlafen", "geschlafen", "schlief"],
  glucose: ["sugar", "glucose", "blutzucker", "zucker", "glukose"],
  heart_rate: ["pulse", "bpm", "puls", "herzfrequenz", "herzschlag", "heartbeat"],
};

/** What the question is about; "heart rate" is two words, so it is read as a pair. */
export const answerTopic = (text: string): Topic | null => {
  const words = spokenWords(text);
  const has = (topic: Topic) => words.some((word) => TOPIC_WORDS[topic].includes(word));
  if (has("sleep")) return "sleep";
  if (has("glucose")) return "glucose";
  const heartRate = words.some(
    (word, index) =>
      word === "heart" && ["rate", "rates"].includes(words[index + 1] ?? ""),
  );
  return heartRate || has("heart_rate") ? "heart_rate" : null;
};

const pad = (n: number): string => String(n).padStart(2, "0");

/**
 * A time named in the question, as "HH:MM": "20:30", "20.30", "8.30 pm",
 * "8 p.m.", "20 Uhr 30", "um 8 Uhr". Null when none is named. "am" and
 * "pm" are read in English only: in German "am" means "on" or "at".
 */
export const askedTime = (text: string, language: SpeechLanguage): string | null => {
  const lower = text.toLowerCase();
  const meridiem =
    language === "de"
      ? null
      : /\b(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s*([ap])\.?\s?m\b/.exec(lower);
  if (meridiem) {
    const hour = (Number(meridiem[1]) % 12) + (meridiem[3] === "p" ? 12 : 0);
    return `${pad(hour)}:${meridiem[2] ?? "00"}`;
  }
  const clock = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(lower);
  if (clock) return `${pad(Number(clock[1]))}:${clock[2]}`;
  const uhr = /\b([01]?\d|2[0-3])\s*uhr(?:\s*([0-5]\d))?\b/.exec(lower);
  if (uhr) return `${pad(Number(uhr[1]))}:${uhr[2] ?? "00"}`;
  return null;
};

const minutes = (time: string): number => {
  const [hours, mins] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (mins ?? 0);
};

/** The reading closest in time to `time` that has a value for `pick`. */
const nearest = (
  readings: readonly DayReading[],
  time: string,
  pick: (reading: DayReading) => number | null,
): Readonly<{ time: string; value: number }> | null => {
  let best: Readonly<{ time: string; value: number }> | null = null;
  for (const reading of readings) {
    const value = pick(reading);
    if (value === null) continue;
    if (
      best === null ||
      Math.abs(minutes(reading.time) - minutes(time)) <
        Math.abs(minutes(best.time) - minutes(time))
    ) {
      best = { time: reading.time, value };
    }
  }
  return best;
};

const ILLUSTRATIVE: Readonly<Record<SpeechLanguage, string>> = {
  en: "An illustration, not a measurement.",
  de: "Eine Illustration, keine Messung.",
};

const MEASURE_WORDS: Readonly<
  Record<
    "heart_rate" | "glucose",
    Readonly<Record<SpeechLanguage, Readonly<{ name: string; unit: string }>>>
  >
> = {
  heart_rate: {
    en: { name: "heart rate", unit: "beats a minute" },
    de: { name: "die Herzfrequenz", unit: "Schlägen pro Minute" },
  },
  glucose: {
    en: { name: "blood sugar", unit: "milligrams per decilitre" },
    de: { name: "der Blutzucker", unit: "Milligramm pro Deziliter" },
  },
};

const measureAnswer = (
  topic: "heart_rate" | "glucose",
  time: string | null,
  readings: readonly DayReading[],
  language: SpeechLanguage,
): string | null => {
  const pick = (reading: DayReading) =>
    topic === "heart_rate" ? reading.heartRatePerMin : reading.glucoseMgDl;
  const words = MEASURE_WORDS[topic][language];
  if (time !== null) {
    const at = nearest(readings, time, pick);
    if (at === null) return null;
    return language === "en"
      ? `At ${at.time} this person's ${words.name} was about ${at.value} ${words.unit}. ${ILLUSTRATIVE.en}`
      : `Um ${at.time} Uhr lag ${words.name} dieser Person bei etwa ${at.value} ${words.unit}. ${ILLUSTRATIVE.de}`;
  }
  const values = readings.map(pick).filter((value): value is number => value !== null);
  if (values.length === 0) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  return language === "en"
    ? `Over the day this person's ${words.name} went from about ${low} to ${high} ${words.unit}. ${ILLUSTRATIVE.en}`
    : `Über den Tag lag ${words.name} dieser Person zwischen etwa ${low} und ${high} ${words.unit}. ${ILLUSTRATIVE.de}`;
};

const BANDS_DE: Readonly<Record<string, string>> = {
  High: "hoch",
  Medium: "mittel",
  Low: "niedrig",
};

const sleepAnswer = (night: MockNight, language: SpeechLanguage): string => {
  const score = night.score.parts.reduce((sum, part) => sum + part.value, 0);
  return language === "en"
    ? `This person slept from ${night.bedtime} to ${night.wake}. The sleep score is ${score}, ${night.score.band.toLowerCase()}. ${ILLUSTRATIVE.en}`
    : `Diese Person hat von ${night.bedtime} bis ${night.wake} Uhr geschlafen. Der Schlafwert ist ${score}, ${BANDS_DE[night.score.band] ?? night.score.band}. ${ILLUSTRATIVE.de}`;
};

/** Each focus in German, with its article. */
const FOCUS_DE: Readonly<Record<TwinFocusId, string>> = {
  heart: "das Herz",
  lung: "die Lunge",
  brain: "das Gehirn",
  liver: "die Leber",
  kidney: "die Nieren",
  pancreas: "die Bauchspeicheldrüse",
  bloodvasculature: "die Blutgefäße",
  musculoskeletal: "der Bewegungsapparat",
  cardiovascular: "das Herz-Kreislauf-System",
  respiratory: "die Atemwege",
  nervous: "das Nervensystem",
  digestive: "das Verdauungssystem",
  metabolic: "der Stoffwechsel",
  endocrine: "das Hormonsystem",
  reproductive: "die Fortpflanzungsorgane",
  integumentary: "die Haut",
};

/** The foci named in the plural: "Here are the lungs", "Hier sind die Nieren". */
const PLURAL_EN: ReadonlySet<TwinFocusId> = new Set([
  "lung",
  "kidney",
  "bloodvasculature",
]);
const PLURAL_DE: ReadonlySet<TwinFocusId> = new Set([
  "kidney",
  "bloodvasculature",
  "respiratory",
  "reproductive",
]);

export const focusAnswer = (id: TwinFocusId, language: SpeechLanguage): string =>
  language === "en"
    ? `Here ${PLURAL_EN.has(id) ? "are" : "is"} the ${twinFocus(id).label.toLowerCase()}.`
    : `Hier ${PLURAL_DE.has(id) ? "sind" : "ist"} ${FOCUS_DE[id]}.`;

/** When the question is none of the above: what the kiosk can answer. */
export const KIOSK_ANSWER_HELP: Readonly<Record<SpeechLanguage, string>> = {
  en: "I can tell you about this person's heart rate, blood sugar and sleep, or show you an organ.",
  de: "Ich kann über Herzfrequenz, Blutzucker und Schlaf dieser Person sprechen oder ein Organ zeigen.",
};

/** What the kiosk's help can be made of: the shared help's parts (`helpKinds`). */
const URGENT_PARTS = [
  "crisis",
  "someone",
  "overdose",
  "emergency",
  "violence",
  "unchecked",
  "serious",
] as const satisfies readonly HelpPart[];

/** The help on the screen: what it says, in order, and which danger is kept behind it. */
export type HelpUp = Readonly<{
  parts: readonly HelpPart[];
  /** What a later sentence is read together with, by the shared rule; null for none. */
  kept: Help | null;
}>;

/**
 * What the shared list leaves out and a stand can hear, in the plain words of
 * `spokenWords` (no umlauts): one shouted word, asking for a doctor or an
 * emergency number, a racing heart, and German for an aching heart or chest,
 * dizziness and feeling ill. A bare "help" may only ask how the
 * kiosk works, so it gets the numbers without saying that something is wrong.
 */
const SHOUTED =
  /^(a |an |ein |einen )?(heart attack|stroke|herzinfarkt|herzanfall|schlaganfall)$/;
const SHOUTED_HELP =
  /^(please |bitte )?(help|help me|help us|hilfe|zu hilfe|hilf mir|helft mir|helfen sie mir|i need help|we need help|can you help me|ich brauche hilfe|wir brauchen hilfe|konnen sie mir helfen|kannst du mir helfen)( please| bitte)?$/;
const DOCTOR =
  /\b(need|get|call|fetch) (me )?(a|the) doctor\b|\b(brauche|brauchen|braucht|ruf|rufe|rufen|ruft|hol|hole|holen|holt) (\w+ ){0,2}(arzt|arztin)\b/;
/** Read from the text itself: `spokenWords` keeps no digits. */
const EMERGENCY_NUMBER =
  /\b(call|dial|phone|ring|ruf|rufe|rufen|ruft|wähl|wähle|wählen|wählt)\b.{0,20}\b(911|999|112|117|143|144|145|147)\b/iu;
/** "My" heart: "Is the heart beating fast at 3 am?" asks about the day on screen. */
const RACING_HEART = /\bmy heart (is |s )?(beating|going|pounding) (\w+ ){0,2}fast\b/;
const UNWELL = /\bi (don t|do not|dont) feel (\w+ ){0,2}(well|good)\b/;
const GERMAN_SIGNS =
  /\b(herz (tut|tun) (\w+ ){0,2}weh|herz schmerzt|tut (mir )?(das herz|die brust) (\w+ ){0,2}weh|herzschmerz(en)?|herzrasen|herz rast|schwind(e)?lig|ohnmachtig|mir ist (\w+ ){0,2}(schlecht|ubel)|mir geht es (\w+ ){0,2}(nicht gut|schlecht))\b/;

/** Asking for an ambulance, which the shared list leaves out too. */
const AMBULANCE_WORDS: ReadonlySet<string> = new Set([
  "ambulance",
  "paramedic",
  "paramedics",
  "ambulanz",
  "krankenwagen",
  "rettungswagen",
  "notarzt",
  "sanitater",
]);

/** A sign the shared list knows, for one that only the kiosk's own words name. */
const LISTED_SIGN = "I have chest pain";

/**
 * What the screen says for a new danger, with the help still on it. One screen
 * shows one answer, so this is the kiosk's own: a new danger never takes away
 * where to call for an ambulance or a poisoning. Help for an emergency stays
 * first, and the new danger comes below it, with the violence the shared rule
 * keeps beside one's own crisis. Help for an overdose says all that
 * the one for an emergency does and names the crisis lines too, so only
 * violence comes with it, named now or before. The chat shows the
 * help for someone else there as well; here it would name no new number, and
 * both together are longer than any help looked at on the screen so far. An
 * emergency named after it takes its place.
 */
const partsFor = (needed: Help, up: HelpUp | null): readonly HelpPart[] => {
  const shown = up?.parts ?? [];
  const inEmergency = shown.includes("emergency");
  if (needed.kind === "emergency") {
    return inEmergency && needed.also === undefined ? shown : helpKinds(needed);
  }
  if (needed.kind === "overdose" || up?.kept?.kind === "overdose") {
    const violence = [needed.also, up?.kept?.also, ...shown].includes("violence");
    return violence ? ["overdose", "violence"] : ["overdose"];
  }
  if (!inEmergency) return helpKinds(needed);
  const { kind, also } = needed;
  return also === undefined ? ["emergency", kind] : ["emergency", kind, also];
};

/**
 * The help what was heard calls for, or null. The chat leaves the serious
 * signs (chest pain, fainting) to its model; the kiosk has none, so here they
 * get their fixed text too. Rather once too often than never.
 *
 * `up` is the help still on the screen. What is kept behind it is the shared
 * rule's (`helpFor`, `keptHelp`), and so is the order with a serious sign
 * (`helpKinds`). A sign after an emergency or an overdose
 * has the help on the screen read again: "see a doctor today" is weaker.
 * A sign only the kiosk's own words name counts like a listed one.
 */
export const urgentHelp = (text: string, up: HelpUp | null = null): HelpUp | null => {
  const kept = up?.kept ?? null;
  const words = spokenWords(text);
  const said = words.join(" ");
  const ownSign = RACING_HEART.test(said) || UNWELL.test(said) || GERMAN_SIGNS.test(said);
  // `helpFor` alone would bring back the kept help for any sentence at all.
  const needed = helpNeeded(text) === null ? null : helpFor(text, kept);
  if (needed !== null) {
    const stays = needed.kind === "unchecked" ? needed : stayingHelp(needed);
    const withSign = ownSign ? (helpFor(LISTED_SIGN, needed) ?? needed) : needed;
    return { parts: partsFor(withSign, up), kept: keptHelp(stays, kept) };
  }
  if (
    SHOUTED.test(said) ||
    DOCTOR.test(said) ||
    EMERGENCY_NUMBER.test(text) ||
    words.some((word) => AMBULANCE_WORDS.has(word))
  ) {
    return { parts: partsFor({ kind: "emergency", language: "en" }, up), kept };
  }
  if (ownSign || seriousSign(text)) {
    if (up?.parts.some((part) => part === "emergency" || part === "overdose")) return up;
    const both = helpFor(LISTED_SIGN, kept);
    return { parts: both === null ? ["serious"] : helpKinds(both), kept };
  }
  // A bare "help" names no danger, so it never replaces help for one.
  return up === null && SHOUTED_HELP.test(said)
    ? { parts: ["unchecked"], kept: null }
    : null;
};

/** After the help: the nearest person who can do something. */
export const KIOSK_TELL_THE_STAND: Readonly<Record<SpeechLanguage, string>> = {
  en: "Please tell the person at the stand too.",
  de: "Bitte sagen Sie auch der Person am Stand Bescheid.",
};

/**
 * Which fixed answer fits what was heard: the kiosk's speak route takes this
 * key, never the sentence, so nobody at the machine can make the kiosk say
 * words of their own. The server builds the sentence again from the key and
 * its own copy of the synthetic day (`answerText`).
 */
export const kioskAnswerKeySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("measure"),
    topic: z.enum(["heart_rate", "glucose"]),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
  }),
  z.object({ kind: z.literal("sleep") }),
  z.object({ kind: z.literal("focus"), focus: z.enum(TWIN_FOCUS_IDS) }),
  z.object({ kind: z.literal("help") }),
  z.object({
    kind: z.literal("urgent"),
    parts: z.array(z.enum(URGENT_PARTS)).min(1).max(3),
  }),
]);

export type KioskAnswerKey = z.infer<typeof kioskAnswerKeySchema>;

const HELP_KEY: KioskAnswerKey = { kind: "help" };

/** The sentence for a key, or null when the day has nothing for it. */
export const answerText = (
  key: KioskAnswerKey,
  language: SpeechLanguage,
  source: Pick<KioskAnswerSource, "readings" | "night">,
): string | null => {
  switch (key.kind) {
    case "measure":
      return measureAnswer(key.topic, key.time, source.readings, language);
    case "sleep":
      return source.night === null ? null : sleepAnswer(source.night, language);
    case "focus":
      return focusAnswer(key.focus, language);
    case "help":
      return KIOSK_ANSWER_HELP[language];
    case "urgent":
      return [
        ...key.parts.map((part) => spokenHelp(part, language)),
        KIOSK_TELL_THE_STAND[language],
      ].join(" ");
  }
};

/** The key of the answer to a question that calls for no help. Never one without a sentence. */
const kioskAnswerKey = (
  text: string,
  language: SpeechLanguage,
  source: KioskAnswerSource,
): KioskAnswerKey => {
  const topic = answerTopic(text);
  if (topic === "sleep" && source.night !== null) return { kind: "sleep" };
  if (topic === "heart_rate" || topic === "glucose") {
    const key: KioskAnswerKey = {
      kind: "measure",
      topic,
      time: askedTime(text, language) ?? source.beatTime,
    };
    if (answerText(key, language, source) !== null) return key;
  }
  const focus = spokenFocusId(text);
  if (focus !== null) return { kind: "focus", focus };
  return HELP_KEY;
};

/** An answer as the screen shows it, and the key that has it read aloud. */
export type KioskReply = Readonly<{
  key: KioskAnswerKey;
  text: string;
  /** What to hand back with the next sentence while this help is up; null for an answer. */
  help: HelpUp | null;
}>;

/**
 * The answer to what was heard, in the language picked. Its text is never
 * empty. Null when help is up and nothing new was named: it stays as it is,
 * and the question is not answered.
 */
export const kioskReply = (
  text: string,
  language: SpeechLanguage,
  source: KioskAnswerSource,
  up: HelpUp | null = null,
): KioskReply | null => {
  // First of all: "a heart attack" is not a wish to see the heart.
  const help = urgentHelp(text, up);
  if (help === null && up !== null) return null;
  const key: KioskAnswerKey =
    help === null
      ? kioskAnswerKey(text, language, source)
      : { kind: "urgent", parts: [...help.parts] };
  const answer = answerText(key, language, source);
  return answer === null
    ? { key: HELP_KEY, text: KIOSK_ANSWER_HELP[language], help: null }
    : { key, text: answer, help };
};
