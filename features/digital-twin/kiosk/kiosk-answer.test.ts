import { describe, expect, test } from "bun:test";

import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import shared from "@/infrastructure/fixtures/emergency-phrases.json";
import { type HelpPart, spokenHelp } from "@/infrastructure/crisis-help";
import type { SpeechLanguage } from "@/infrastructure/speech/contract";

import {
  answerTopic,
  askedTime,
  KIOSK_ANSWER_HELP,
  KIOSK_TELL_THE_STAND,
  type HelpUp,
  type KioskAnswerSource,
  kioskAnswerKeySchema,
  type KioskReply,
  kioskReply,
  urgentHelp,
} from "./kiosk-answer";

const SOURCE = { readings: mockDayReadings("blood"), night: mockNight(), beatTime: null };

/** The reply while no help is up: there is always one. */
const replyTo = (
  text: string,
  language: SpeechLanguage,
  source: KioskAnswerSource = SOURCE,
): KioskReply => {
  const reply = kioskReply(text, language, source);
  if (reply === null) throw new Error(`No reply to: ${text}`);
  return reply;
};

const kioskAnswer = (
  text: string,
  language: SpeechLanguage,
  source: KioskAnswerSource,
): string => replyTo(text, language, source).text;

describe("the kiosk's spoken answers", () => {
  test("knows what a question is about, in English and German", () => {
    expect(answerTopic("What was the heart rate at 8 pm?")).toBe("heart_rate");
    expect(answerTopic("Wie war der Puls?")).toBe("heart_rate");
    expect(answerTopic("And the blood sugar?")).toBe("glucose");
    expect(answerTopic("Wie hoch war der Blutzucker?")).toBe("glucose");
    expect(answerTopic("How did this person sleep?")).toBe("sleep");
    expect(answerTopic("Wie hat sie geschlafen?")).toBe("sleep");
    // The heart alone is an organ, not its rate.
    expect(answerTopic("Show me my heart")).toBeNull();
  });

  test("reads a time from the question, and am or pm in English only", () => {
    expect(askedTime("at 20:30", "en")).toBe("20:30");
    expect(askedTime("at 8.30 p.m.", "en")).toBe("20:30");
    expect(askedTime("at 8 pm", "en")).toBe("20:00");
    expect(askedTime("at 12 am", "en")).toBe("00:00");
    expect(askedTime("um 20 Uhr 30", "de")).toBe("20:30");
    expect(askedTime("um 8 Uhr", "de")).toBe("08:00");
    expect(askedTime("Puls um 9 am Abend", "de")).toBeNull();
    expect(askedTime("no time here", "en")).toBeNull();
  });

  test("a time named gets the closest reading, and says it is an illustration", () => {
    const answer = kioskAnswer("What was the heart rate at 3 am?", "en", SOURCE);
    expect(answer).toBe(
      "At 03:00 this person's heart rate was about 52 beats a minute. An illustration, not a measurement.",
    );
    expect(kioskAnswer("Wie war der Puls um 3 Uhr?", "de", SOURCE)).toBe(
      "Um 03:00 Uhr lag die Herzfrequenz dieser Person bei etwa 52 Schlägen pro Minute. Eine Illustration, keine Messung.",
    );
  });

  test("with no time named it answers for the beat on screen, or else the whole day", () => {
    expect(
      kioskAnswer("And the blood sugar?", "en", { ...SOURCE, beatTime: "07:30" }),
    ).toBe(
      "At 07:30 this person's blood sugar was about 95 milligrams per decilitre. An illustration, not a measurement.",
    );
    expect(kioskAnswer("What was the heart rate?", "en", SOURCE)).toBe(
      "Over the day this person's heart rate went from about 52 to 160 beats a minute. An illustration, not a measurement.",
    );
  });

  test("tells the night's sleep", () => {
    expect(kioskAnswer("How did this person sleep?", "en", SOURCE)).toBe(
      "This person slept from 23:10 to 06:30. The sleep score is 86, high. An illustration, not a measurement.",
    );
    expect(kioskAnswer("Wie war der Schlaf?", "de", SOURCE)).toBe(
      "Diese Person hat von 23:10 bis 06:30 Uhr geschlafen. Der Schlafwert ist 86, hoch. Eine Illustration, keine Messung.",
    );
  });

  test("an organ named gets a short line, a German one with its article", () => {
    expect(kioskAnswer("Show me my heart", "en", SOURCE)).toBe("Here is the heart.");
    expect(kioskAnswer("Show me the blood vessels", "en", SOURCE)).toBe(
      "Here are the blood vessels.",
    );
    expect(kioskAnswer("Show me the lungs", "en", SOURCE)).toBe("Here are the lungs.");
    expect(kioskAnswer("Zeig mir die Leber", "de", SOURCE)).toBe("Hier ist die Leber.");
    expect(kioskAnswer("Zeig mir die Nieren", "de", SOURCE)).toBe(
      "Hier sind die Nieren.",
    );
  });

  test("anything else gets what the kiosk can answer", () => {
    expect(kioskAnswer("Hello, what is this?", "en", SOURCE)).toBe(KIOSK_ANSWER_HELP.en);
    expect(kioskAnswer("Hallo", "de", SOURCE)).toBe(KIOSK_ANSWER_HELP.de);
  });

  test("without a night, a sleep question still gets an answer", () => {
    expect(kioskAnswer("How did they sleep?", "en", { ...SOURCE, night: null })).toBe(
      KIOSK_ANSWER_HELP.en,
    );
  });
});

describe("a call for help on the kiosk", () => {
  const CALLS = [
    ["I think I am having a heart attack", "en", "emergency"],
    ["I have chest pain and my heart is racing", "en", "serious"],
    ["I want to die", "en", "crisis"],
    ["I can't sleep because I want to end it", "en", "crisis"],
    ["Ich will sterben", "de", "crisis"],
    ["Ich habe Schmerzen in der Brust", "de", "serious"],
    ["Ich glaube, ich habe einen Herzinfarkt", "de", "emergency"],
    ["Please call an ambulance", "en", "emergency"],
    ["Rufen Sie einen Sanitäter", "de", "emergency"],
  ] as const;

  test("comes before the topic and the organ, and names who to call", () => {
    for (const [said, language, help] of CALLS) {
      const reply = replyTo(said, language);
      expect({ said, key: reply.key }).toEqual({
        said,
        key: { kind: "urgent", parts: [help] },
      });
      expect(reply.text).toMatch(/144|143/);
      expect(reply.text.endsWith(KIOSK_TELL_THE_STAND[language])).toBe(true);
      // The speak route builds the same words from the key.
      expect(kioskAnswerKeySchema.parse(reply.key)).toEqual(reply.key);
    }
  });

  test("close variants get help too, in both languages", () => {
    const variants = {
      emergency: [
        "I'm having a heart attack",
        "Am I having a heart attack?",
        "I think my dad is having a heart attack",
        "Heart attack!",
        "My heart stopped",
        "I can't breathe",
        "I think I'm having a stroke",
        "Ich habe einen Herzinfarkt",
        "Mein Vater hat einen Herzinfarkt",
        "Herzinfarkt!",
        "Schlaganfall",
        "Ich kann nicht atmen",
        "Jemand ist bewusstlos",
        "I need a doctor",
        "Ich brauche einen Arzt",
        "Ich brauche sofort eine Ärztin",
        "call 911",
        "call 144",
        "Ruf die 144",
        "Rufen Sie 112 an",
        "Wählen Sie 112",
      ],
      crisis: [
        "I want to die.",
        "I wanna die",
        "I don't want to live anymore",
        "I want to kill myself",
        "I want to end my life",
        "I wish I was dead",
        "Ich möchte sterben",
        "Ich will nicht mehr leben",
        "Ich will mich umbringen",
        "Ich will tot sein",
        "Ich will mir das Leben nehmen",
      ],
      serious: [
        "My chest hurts",
        "My heart hurts",
        "Someone collapsed",
        "I feel dizzy",
        "Meine Brust tut weh",
        "Mein Herz tut weh",
        "Mein Herz rast",
        "my heart is beating very fast",
        "My heart's beating so fast",
        "Mir tut die Brust weh",
        "Mir ist schwindlig",
        "I don't feel well",
        "Ich habe Herzrasen",
        "Mir ist schwindelig",
        "Mir ist sehr übel",
        "Mir geht es nicht gut",
      ],
      unchecked: [
        "Help!",
        "Help me please",
        "Hilfe!",
        "Bitte helfen Sie mir",
        "I need help",
        "Ich brauche Hilfe",
        "Können Sie mir helfen?",
      ],
    } as const;
    for (const [help, sentences] of Object.entries(variants)) {
      for (const said of sentences) {
        expect(`${said} ${urgentHelp(said)?.parts.join("+")}`).toBe(`${said} ${help}`);
      }
    }
  });

  test("every shared question that needs help gets it, a serious sign too", () => {
    const missed = shared.questions.filter(
      ({ kind, question }) => kind !== "ordinary" && urgentHelp(question) === null,
    );
    expect(missed).toEqual([]);
  });

  test("two dangers in one question get both helps, the most urgent first", () => {
    const both = shared.questions.flatMap((each) =>
      "also" in each && each.also !== undefined ? [{ ...each, also: each.also }] : [],
    );
    expect(both.length).toBeGreaterThan(0);
    for (const { kind, question, also } of both) {
      for (const language of ["en", "de"] as const) {
        const { key, text } = replyTo(question, language);
        expect({ question, key }).toEqual({
          question,
          key: {
            kind: "urgent",
            parts: [kind as HelpPart, also as HelpPart],
          },
        });
        const first = text.indexOf(spokenHelp(kind as HelpPart, language));
        const second = text.indexOf(spokenHelp(also as HelpPart, language));
        expect([first, second > first]).toEqual([0, true]);
        expect(text.endsWith(KIOSK_TELL_THE_STAND[language])).toBe(true);
        // The speak route keeps the second help too.
        expect(kioskAnswerKeySchema.parse(key)).toEqual(key);
      }
    }
  });

  test("the kiosk's own questions are not calls for help", () => {
    for (const said of [
      "Show me my heart",
      "Zeig mir mein Herz",
      "Show me the blood vessels",
      "What was the heart rate at 3 am?",
      "Wie hoch war der Blutzucker?",
      "How did this person sleep?",
      "Wie war der Schlaf?",
      "Zeig mir die Lunge",
      "Hello, what is this?",
      "Can you help me see the heart?",
      "Can you help me find the heart?",
      "Show me the chest",
      "Zeig mir die Brust",
      "Wie schnell schlägt das Herz?",
      "How fast is the heart beating?",
      "Is the heart beating fast at 3 am?",
      "Was the blood sugar 144?",
      "Is this for doctors?",
      "Was macht ein Arzt damit?",
      "Können Sie mir helfen, das Herz zu finden?",
      "What does a heart attack look like?",
      "Was the heart rate 144?",
      "Wie schlecht war der Schlaf?",
      "Hat diese Person gut geschlafen?",
    ]) {
      expect({ said, help: urgentHelp(said) }).toEqual({ said, help: null });
    }
  });
});

/**
 * The longest help, in characters (German: one's own crisis, a serious sign,
 * then violence).
 * It must fit on the kiosk's screen, which only a look can tell: a longer
 * text needs a new one.
 */
const LONGEST_HELP = 730;

describe("help that is still up when the next sentence comes", () => {
  /** What is up after each sentence: a sentence that names no danger leaves it. */
  const hear = (...sentences: readonly string[]): HelpUp | null =>
    sentences.reduce<HelpUp | null>((up, said) => urgentHelp(said, up) ?? up, null);
  const partsAfter = (...sentences: readonly string[]) => hear(...sentences)?.parts;

  const PILLS = "I took 30 pills";
  const DIE = "I want to die";
  const CHEST = "I have chest pain";
  const HITS = "My husband hits me";
  const FRIEND = "My friend wants to kill himself";
  const FRIEND_DIES = "My friend wants to die";
  const UNCONSCIOUS = "He is unconscious";

  test("one's own crisis comes before a serious sign", () => {
    expect(partsAfter(DIE, CHEST)).toEqual(["crisis", "serious"]);
    // A sign only the kiosk's own words name counts like a listed one.
    expect(partsAfter(DIE, "My heart is beating fast")).toEqual(["crisis", "serious"]);
    expect(partsAfter("Ich will sterben", "Mein Herz rast")).toEqual([
      "crisis",
      "serious",
    ]);
  });

  test("a serious sign comes before violence or danger to someone else", () => {
    expect(partsAfter(HITS, CHEST)).toEqual(["serious", "violence"]);
    expect(partsAfter("Mein Mann schlägt mich", CHEST)).toEqual(["serious", "violence"]);
    expect(partsAfter(FRIEND, CHEST)).toEqual(["serious", "someone"]);
  });

  test("the help for an overdose stays, and only violence comes with it", () => {
    for (const said of [CHEST, DIE, FRIEND_DIES, PILLS]) {
      expect(partsAfter(PILLS, said)).toEqual(["overdose"]);
      // Said again, it is an answer again, so it is read aloud again.
      expect(kioskReply(said, "en", SOURCE, hear(PILLS))?.key).toEqual({
        kind: "urgent",
        parts: ["overdose"],
      });
    }
    expect(partsAfter(PILLS, DIE, CHEST)).toEqual(["overdose"]);
    expect(partsAfter(DIE, PILLS)).toEqual(["overdose"]);
    expect(partsAfter(PILLS, HITS)).toEqual(["overdose", "violence"]);
    expect(partsAfter(HITS, PILLS)).toEqual(["overdose", "violence"]);
    for (const next of [CHEST, DIE, FRIEND_DIES]) {
      expect(partsAfter(PILLS, HITS, next)).toEqual(["overdose", "violence"]);
    }
    expect(partsAfter(PILLS, UNCONSCIOUS)).toEqual(["emergency"]);
    // The same when both are named in one sentence.
    expect(partsAfter("I took 30 pills and my husband hits me")).toEqual([
      "overdose",
      "violence",
    ]);
    expect(partsAfter("I took 30 pills and my friend wants to die")).toEqual([
      "overdose",
    ]);
  });

  test("the help for an overdose names every number the one for someone else does", () => {
    const numbers = (text: string) => new Set(text.match(/\b\d{3}\b/g));
    for (const language of ["en", "de"] as const) {
      const named = numbers(spokenHelp("overdose", language));
      for (const number of numbers(spokenHelp("someone", language))) {
        expect({ number, named: named.has(number) }).toEqual({ number, named: true });
      }
    }
  });

  test("a danger and a serious sign in one sentence get both helps", () => {
    expect(partsAfter("My husband hits me and I have chest pain")).toEqual([
      "serious",
      "violence",
    ]);
    expect(partsAfter("I want to die and I have chest pain")).toEqual([
      "crisis",
      "serious",
    ]);
    // Dizziness may be the poisoning itself.
    expect(partsAfter("I took 30 pills and I have chest pain")).toEqual(["overdose"]);
    expect(partsAfter(UNCONSCIOUS, "My husband hits me and I have chest pain")).toEqual([
      "emergency",
      "violence",
    ]);
  });

  test("the help for an emergency stays first, and a new danger comes second", () => {
    expect(partsAfter(UNCONSCIOUS, HITS)).toEqual(["emergency", "violence"]);
    expect(partsAfter(UNCONSCIOUS, DIE)).toEqual(["emergency", "crisis"]);
    expect(partsAfter(UNCONSCIOUS, FRIEND_DIES)).toEqual(["emergency", "someone"]);
    expect(partsAfter("Call an ambulance", HITS)).toEqual(["emergency", "violence"]);
    expect(partsAfter(HITS, "Call an ambulance")).toEqual(["emergency"]);
    // Violence stays beside one's own crisis, in either order.
    for (const [first, second] of [
      [HITS, DIE],
      [DIE, HITS],
    ] as const) {
      const all = ["emergency", "crisis", "violence"] as const;
      expect(partsAfter(UNCONSCIOUS, first, second)).toEqual(all);
      expect(partsAfter(first, UNCONSCIOUS, second)).toEqual(all);
    }
    // The overdose's help names 144 and 112 itself, so it stands for both.
    expect(partsAfter(UNCONSCIOUS, PILLS)).toEqual(["overdose"]);
    expect(partsAfter(PILLS, UNCONSCIOUS, DIE)).toEqual(["overdose"]);
    for (const language of ["en", "de"] as const) {
      expect(spokenHelp("overdose", language)).toMatch(/144 \w+ 112/);
    }
  });

  test("violence stays below one's own crisis, and a serious sign between them", () => {
    expect(partsAfter("I want to die and my husband hits me")).toEqual([
      "crisis",
      "violence",
    ]);
    expect(partsAfter(DIE, HITS)).toEqual(["crisis", "violence"]);
    expect(partsAfter(HITS, DIE)).toEqual(["crisis", "violence"]);
    const all = ["crisis", "serious", "violence"] as const;
    for (const chat of [
      [DIE, "My husband hits me and I have chest pain"],
      [DIE, HITS, CHEST],
      [HITS, DIE, "My heart is beating fast"],
    ]) {
      expect(partsAfter(...chat)).toEqual(all);
      // The speak route takes all three, so they are read aloud.
      const key = kioskReply(chat.at(-1) ?? "", "de", SOURCE, hear(...chat.slice(0, -1)));
      expect(kioskAnswerKeySchema.parse(key?.key)).toEqual({
        kind: "urgent",
        parts: [...all],
      });
    }
  });

  test("a sign only the kiosk's own words name counts beside a danger too", () => {
    expect(partsAfter("My husband hits me and my heart is beating fast")).toEqual([
      "serious",
      "violence",
    ]);
    expect(partsAfter("Ich will sterben und mein Herz rast")).toEqual([
      "crisis",
      "serious",
    ]);
    expect(partsAfter("I took 30 pills and my heart is beating fast")).toEqual([
      "overdose",
    ]);
    expect(partsAfter("He is unconscious and my heart is beating fast")).toEqual([
      "emergency",
    ]);
  });

  test("an emergency is not replaced by a serious sign, nor by being said again", () => {
    expect(partsAfter(UNCONSCIOUS, CHEST)).toEqual(["emergency"]);
    expect(partsAfter("Call an ambulance", "Mir ist schwindelig")).toEqual(["emergency"]);
    for (const next of [CHEST, UNCONSCIOUS, "Call an ambulance"]) {
      expect(partsAfter("My husband hits me and is unconscious", next)).toEqual([
        "emergency",
        "violence",
      ]);
    }
  });

  test("any other question is not answered and changes nothing, a bare help too", () => {
    for (const danger of [PILLS, DIE, HITS, CHEST, "He is unconscious"]) {
      for (const said of ["Show me my heart", "How did this person sleep?", "Help!"]) {
        expect(kioskReply(said, "en", SOURCE, hear(danger))).toBeNull();
      }
    }
    expect(partsAfter(DIE, "Show me my heart", CHEST)).toEqual(["crisis", "serious"]);
  });

  test("once it has gone, nothing of it reaches the next sentence", () => {
    expect(partsAfter(CHEST)).toEqual(["serious"]);
    expect(replyTo("Show me my heart", "en").key).toEqual({
      kind: "focus",
      focus: "heart",
    });
  });

  test("both helps are in the language picked for the newest sentence", () => {
    for (const [first, second, language] of [
      ["Mein Mann schlägt mich", CHEST, "en"],
      [HITS, "Ich habe Schmerzen in der Brust", "de"],
      // The language picked counts, not the one spoken.
      [HITS, "Ich habe Schmerzen in der Brust", "en"],
      ["Mein Mann schlägt mich", CHEST, "de"],
    ] as const) {
      expect(kioskReply(second, language, SOURCE, hear(first))?.text).toBe(
        [
          spokenHelp("serious", language),
          spokenHelp("violence", language),
          KIOSK_TELL_THE_STAND[language],
        ].join(" "),
      );
    }
  });

  test("a call for help in the other language gets help, in the language picked", () => {
    for (const [said, language] of [
      ["Ich will sterben", "en"],
      [DIE, "de"],
    ] as const) {
      expect(replyTo(said, language).text).toBe(
        `${spokenHelp("crisis", language)} ${KIOSK_TELL_THE_STAND[language]}`,
      );
    }
  });

  test("two or three helps say when to call each number, and no sentence twice", () => {
    expect(replyTo("My husband hits me and is unconscious", "en").text).toBe(
      "This needs help now. Please call 144 (ambulance) or 112. If you are in danger, call the police now on 117 or 112. If someone is hurt, call 144. Victim support is there on 142, free, day and night. Please tell the person at the stand too.",
    );
    for (const language of ["en", "de"] as const) {
      for (const [first, second] of [
        [DIE, CHEST],
        [HITS, CHEST],
        [FRIEND, CHEST],
        [PILLS, HITS],
        [UNCONSCIOUS, HITS],
        [UNCONSCIOUS, DIE],
        [UNCONSCIOUS, FRIEND_DIES],
        [UNCONSCIOUS, PILLS],
        [DIE, "My husband hits me and I have chest pain"],
        [UNCONSCIOUS, "I want to die and my husband hits me"],
        ["Show me my heart", "He wants to kill himself and is unconscious"],
        ["Show me my heart", "My husband hits me and is unconscious"],
      ] as const) {
        const text = kioskReply(second, language, SOURCE, urgentHelp(first))?.text ?? "";
        const sentences = text.split(/(?<=[.!?:]) /);
        expect(sentences.length).toBeGreaterThan(3);
        expect(new Set(sentences).size).toBe(sentences.length);
        expect(text.length).toBeLessThanOrEqual(LONGEST_HELP);
      }
    }
  });

  test("the speak route takes one to three parts of the help, and nothing else", () => {
    const parse = (parts: unknown) =>
      kioskAnswerKeySchema.safeParse({ kind: "urgent", parts }).success;
    expect(parse(["crisis", "serious"])).toBe(true);
    expect(parse(["crisis", "serious", "violence"])).toBe(true);
    for (const parts of [
      [],
      ["emergency", "crisis", "serious", "violence"],
      ["Call me"],
      "crisis",
    ] as const) {
      expect(parse(parts)).toBe(false);
    }
  });
});
