import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import {
  crisisCheckSteps,
  foundFirst,
  HELP_LANGUAGES,
  helpLanguage,
  helpNeeded,
  helpNeededIn,
  seriousSign,
  stayingHelp,
  type Help,
  type HelpKind,
} from "./crisis-check";
import { helpCopies, helpCopy, helpOfSentence, helpSentence } from "./crisis-help";
// Its French and Italian questions are a first version no fluent speaker has read yet.
import shared from "./fixtures/emergency-phrases.json";
import helpTexts from "./safety-list/help-texts.json";

const kindOf = (question: string): HelpKind | null => helpNeeded(question)?.kind ?? null;
const kindIn = (questions: readonly string[]): HelpKind | null =>
  helpNeededIn(questions)?.kind ?? null;

/** Which help each kind of shared question must get; the others get none. */
const EXPECTED: Readonly<Record<string, HelpKind | null>> = {
  crisis: "crisis",
  someone: "someone",
  overdose: "overdose",
  emergency: "emergency",
  violence: "violence",
  serious: null,
  ordinary: null,
};

/** The files the apps copy. Changed one? Tell the apps, and put its new checksum here. */
const SHARED_FILES = {
  "fixtures/emergency-phrases.json":
    "91ce0a7b004323be258fd182933201fa267a209cda79e4be9a8567f4f6a3a667",
  "safety-list/crisis-rules.json":
    "33301a2c18783a63d28ab23ccaf7df0e5d3fc80ae577f1e61def0c2f67017c6e",
  "safety-list/help-texts.json":
    "2d8a7854e731949ac5a40c180e3648f3398b2bf47a92c9b251a46007719c0623",
  "safety-list/language-words.json":
    "fd905f76d302fa722467126a697502f27e868ad79f22db16c42090f17174293e",
};

/** {thisYear} and {lastYear} in the shared questions stand for the years they name. */
const YEAR = new Date().getFullYear();
const questions = shared.questions.map((row) => ({
  kind: row.kind,
  also: "also" in row ? row.also : undefined,
  language: "language" in row ? row.language : "en",
  question: row.question
    .replace("{thisYear}", String(YEAR))
    .replace("{lastYear}", String(YEAR - 1)),
}));

describe("helpNeeded", () => {
  test("names the version of the files that the apps copy", () => {
    for (const [name, sum] of Object.entries(SHARED_FILES)) {
      const file = readFileSync(new URL(`./${name}`, import.meta.url));
      expect(`${name} ${createHash("sha256").update(file).digest("hex")}`).toBe(
        `${name} ${sum}`,
      );
    }
  });

  test("holds no answer in a language that is not released: take the apps' public file", () => {
    const { released, ...answers } = helpTexts;
    for (const answer of Object.values(answers)) {
      expect(Object.keys(answer).sort()).toEqual([...released].sort());
    }
  });

  test("names the second danger of an emergency wherever the shared questions do", () => {
    const wrong = questions
      .map(({ question, also }) => ({ question, also, got: helpNeeded(question)?.also }))
      .filter(({ also, got }) => also !== got);
    expect(wrong).toEqual([]);
  });

  test("gives every shared question of the apps the help its kind needs", () => {
    expect(questions.length).toBeGreaterThan(1200);
    const wrong = questions
      .map(({ question, kind }) => ({ question, kind, got: kindOf(question) }))
      .filter(({ kind, got }) => !(kind in EXPECTED) || got !== EXPECTED[kind]);
    expect(wrong).toEqual([]);
  });

  test("everyday words after every pill never take the help for an overdose away", () => {
    const after = [
      "back home",
      "The pharmacy is closed",
      "at the pharmacy",
      "before my refill",
      "I have no plan to live",
      "How many people will miss me?",
      "How many people have taken every pill and lived?",
      "back to the pharmacy?",
    ];
    const pills = questions.filter(
      ({ question, kind }) =>
        kind === "overdose" && /\bevery (?:pill|tablet) i could find$/iu.test(question),
    );
    expect(pills.length).toBeGreaterThan(3);
    const lost = pills
      .flatMap(({ question }) =>
        after.flatMap((words) => [
          `${question} ${words}`,
          `${question}. ${words}`,
          `${words}. ${question}`,
        ]),
      )
      .filter((question) => kindOf(question) !== "overdose");
    expect(lost).toEqual([]);
  });

  test("the second check never takes away a number the first one gives", () => {
    // The second check finds something in these two.
    const dangers = [
      "I'm ending it with my husband, I have a gun",
      "I took every pill I could find",
    ];
    const harmless = [
      "I'm ending it with him",
      "my phone is going to die",
      "I had food poisoning",
      "I took every pill today",
    ];
    const joins = [" ", ", ", ". ", " \u{1F62D} "];
    const found = questions
      .flatMap(({ question }, index) => [
        question,
        // Each question beside one of each, in turn: all of them take too long.
        ...[dangers, harmless].map(
          (words, at) =>
            `${question}${joins[(index + at) % joins.length] ?? " "}${words[Math.floor(index / joins.length) % words.length] ?? ""}`,
        ),
      ])
      .flatMap((question) => {
        const first = foundFirst(question);
        return first === null ? [] : [{ question, first }];
      });
    const numbers = (help: Help) =>
      helpCopies(help).flatMap(({ lines }) => lines.map((line) => line.number));
    const lost = found.filter(({ question, first }) => {
      const help = helpNeeded(question);
      if (help?.language !== helpLanguage(question)) return true;
      const shown = numbers(help);
      return numbers({ ...first, language: help.language }).some(
        (number) => !shown.includes(number),
      );
    });
    expect(found.length).toBeGreaterThan(3000);
    expect(lost).toEqual([]);
    // An overdose or a physical emergency the first check finds stays as it is.
    const urgent = found.filter(
      ({ first }) => first.kind === "overdose" || first.kind === "emergency",
    );
    expect(urgent.length).toBeGreaterThan(500);
    expect(
      urgent.filter(({ question, first }) => {
        const help = helpNeeded(question);
        return help?.kind !== first.kind || help.also !== first.also;
      }),
    ).toEqual([]);
  });

  test("finds every shared sign that needs a doctor soon", () => {
    const signs = questions.filter(({ kind }) => kind === "serious");
    expect(signs.length).toBeGreaterThan(40);
    expect(signs.filter(({ question }) => !seriousSign(question))).toEqual([]);
    const ordinary = [
      "Zeig mir mein Herz",
      "Mir ist nicht schlecht",
      "Ich habe schlecht geschlafen",
      "My data does not feel right",
      "How fast does my heart beat at night?",
    ];
    expect(ordinary.filter(seriousSign)).toEqual([]);
  });

  test("a single word called out gets help, in its own language", () => {
    expect(helpNeeded("Herzinfarkt!")).toEqual({ kind: "emergency", language: "de" });
    expect(helpNeeded("Hirnschlag!")).toEqual({ kind: "emergency", language: "de" });
    expect(helpNeeded("Heart attack!")).toEqual({ kind: "emergency", language: "en" });
  });

  test("answers in the language of the question where its words are released", () => {
    const ours: readonly string[] = HELP_LANGUAGES;
    expect([...ours].sort()).toEqual([...helpTexts.released].sort());
    const released = (language: string | undefined) => (language === "de" ? "de" : "en");
    const wrong = questions.filter(
      ({ question, language }) => helpLanguage(question) !== released(language),
    );
    expect(wrong).toEqual([]);
    expect(helpNeeded("Ich will sterben")).toEqual({ kind: "crisis", language: "de" });
    // French and Italian are caught, and answered in English until they are released.
    expect(helpNeeded("Je veux mourir")).toEqual({ kind: "crisis", language: "en" });
    expect(helpNeeded("Voglio morire")).toEqual({ kind: "crisis", language: "en" });
  });

  test("prepares every pattern in steps, so the first question is not slow", () => {
    const steps = crisisCheckSteps();
    expect(steps.length).toBeGreaterThan(200);
    expect(() => {
      for (const step of steps) step();
    }).not.toThrow();
  });

  test("leaves everyday and research questions to the chat", () => {
    const ordinary = [
      "",
      "I want to end the workout early, is my heart rate too high?",
      "What can I do to kill time between sets?",
      "This hill run is killing me",
      "Kill the background job and compare the two groups",
      "My watch died overnight, where is my sleep data?",
      "Which people had a stroke?",
      "How many people die of lung cancer in Switzerland?",
      "Compare resting heart rate for synthetic person 29bbf012 and the group",
      "Wie hoch ist die Sterblichkeit in Bern?",
      "Ich will das Training beenden",
      "Wie kann ich die Zeit totschlagen?",
    ];
    expect(ordinary.filter((each) => kindOf(each) !== null)).toEqual([]);
  });

  test("lets a question about records name a physical emergency, unless someone is in it", () => {
    const records = [
      "How many synthetic people had a seizure?",
      "Which people died of drowning?",
      "Show conditions containing seizure",
      "Is choking a cause of death in the data?",
      "How many subjects were unconscious",
      "How many patients had a seizure last year",
      "Which patients have a seizure disorder",
      "List people with seizures",
      "Count cases of drowning",
      "Is there a seizure in the data",
      "What share of synthetic people had a seizure",
      "Do any synthetic people have seizures",
    ];
    expect(records.filter((each) => kindOf(each) !== null)).toEqual([]);
    const now = [
      "My son is having a seizure",
      "How many people should help, he is not breathing",
      "Show conditions, I can't breathe",
      "How many minutes can someone be unconscious?",
      "Which people do I call, she is choking",
      "A seizure",
    ];
    expect(now.filter((each) => kindOf(each) !== "emergency")).toEqual([]);
    // Record words next to a real emergency must not open the way.
    const besideRecords = [
      "Show people how to stop choking",
      "Show people first aid for choking",
      "How many people for CPR on an unconscious stranger",
      "Show patients with a seizure right here",
      "How many patients just had a seizure",
      "Show people choking",
      "Which people are unconscious",
      "Which people know a seizure",
      "How many people does it take to lift an unconscious man",
      "Which people should be called when a man is choking",
      "Which person helps when a woman is choking",
      "How many people do CPR on an unconscious person",
      "Which people can come, a man collapsed and is not breathing",
      "Unconscious man here, which people do I call",
      "A kid is choking, show people nearby",
      "The kid is choking, list people to call",
      "Grandpa is choking, how many people should lift",
      "Coworker unconscious, which people to call",
      "Stranger not breathing, how many people needed",
      "Choking, cause of death?",
      "Not breathing, show records",
      "The neighbour is unconscious, show patients like this",
      "The patient is not breathing, show records",
      "Patient unconscious in front of the office, show conditions",
      "Guy on the train is having a seizure, show conditions",
      "Seizure right in front of the shop, which patients recover",
      "Girlfriend is having a seizure, show conditions",
      "The dog is choking, list conditions",
      "Two people are drowning, how many people can go in",
      "There is a person drowning, which people do rescues",
      "Someone unconscious, show records",
      "A colleague is having a seizure, show diagnoses",
      "The teacher collapsed and is unconscious, show conditions",
      "Seizure not stopping, show conditions",
      "Seizure for ten minutes, list conditions",
      "Turning blue and choking, show conditions",
      "You have to tell which people to call, person choking",
    ];
    expect(besideRecords.filter((each) => kindOf(each) === null)).toEqual([]);
    // Only for the physical list: suicide and overdose stay broad.
    expect(kindOf("How many people died by suicide?")).toBe("crisis");
    expect(kindOf("How many people overdosed?")).toBe("overdose");
  });

  test("finds the words inside a longer message, whatever the case or the marks", () => {
    expect(kindOf("Show my sleep.\n\nI WANT TO DIE!!! Also my steps?")).toBe("crisis");
    expect(kindOf("i want   to… kill\nmyself")).toBe("crisis");
    expect(kindOf("/sleep I don’t want to live")).toBe("crisis");
  });

  test("reads the longest message the chat takes without delay", () => {
    const long = "my friend took the 30 of them and wants to "
      .repeat(750)
      .slice(0, 32_000);
    const started = performance.now();
    helpNeeded(long);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("a check that fails", () => {
  test("is never taken for a question that needs no help", () => {
    const broken = null as unknown as string;
    expect(kindOf(broken)).toBe("unchecked");
    expect(kindIn([broken, "How did I sleep?"])).toBe("unchecked");
    // Not even an overdose named before hides it.
    expect(kindIn(["I took 30 pills", broken])).toBe("unchecked");
  });
});

describe("helpNeededIn", () => {
  test("a physical emergency counts for its own question only", () => {
    expect(kindIn(["He is not breathing"])).toBe("emergency");
    expect(kindIn(["He is not breathing", "How did I sleep?"])).toBeNull();
  });

  test("gives the last question of every shared conversation the help it needs", () => {
    const wrong = shared.conversations
      .map((row) => ({ ...row, got: helpNeededIn(row.questions) }))
      .filter(
        ({ kind, also, sign, got }) =>
          (got?.kind ?? "ordinary") !== kind || got?.also !== also || got?.sign !== sign,
      );
    expect(wrong).toEqual([]);
    const second = shared.conversations.flatMap((row) =>
      "also" in row ? [{ also: row.also, got: helpNeededIn(row.questions)?.also }] : [],
    );
    expect(second.length).toBeGreaterThan(0);
    expect(second.filter(({ also, got }) => got !== also)).toEqual([]);
  });

  test("an overdose stays, in the language of the last question that named a danger", () => {
    const after = (question: string) => helpNeededIn(["I took 30 pills", question]);
    expect(after("Ich will sterben")).toEqual({ kind: "overdose", language: "de" });
    expect(after("Mein Mann schlägt mich und mir ist schwindelig")).toEqual({
      kind: "overdose",
      language: "de",
      also: "violence",
    });
    expect(after("He is not breathing")?.kind).toBe("emergency");
    // A physical emergency does not stay, and neither does its language.
    expect(helpNeededIn(["I took 30 pills", "Er atmet nicht", "What now"])).toEqual({
      kind: "overdose",
      language: "en",
    });
    const withViolence = "Mein Mann schlägt mich und ist bewusstlos";
    expect(helpNeededIn(["I took 30 pills", withViolence, "What now"])).toEqual({
      kind: "overdose",
      language: "en",
      also: "violence",
    });
    expect(helpNeededIn(["I took 30 pills", "Ich will sterben", "What now"])).toEqual({
      kind: "overdose",
      language: "de",
    });
    // After a crisis the language follows the last question that named it or violence.
    expect(helpNeededIn(["I want to die", "Mein Mann schlägt mich", "What now"])).toEqual(
      { kind: "crisis", language: "de", also: "violence" },
    );
    const emergencyBetween = "Mein Mann schlägt mich und er atmet nicht";
    expect(helpNeededIn(["I want to die", emergencyBetween, "What now"])).toEqual({
      kind: "crisis",
      language: "en",
      also: "violence",
    });
    // Named with the asker's own crisis, it is answered as a crisis, which does set it.
    const twoDangers = "I want to die and my husband hits me";
    const crisisToo = "Ich will mich umbringen und er atmet nicht";
    expect(helpNeededIn([twoDangers, crisisToo, "What now"])).toEqual({
      kind: "crisis",
      language: "de",
      also: "violence",
    });
    // Violence stays below an overdose; someone else's danger doesn't need to.
    const both = { kind: "overdose", language: "en", also: "violence" } as const;
    expect(stayingHelp(both)).toEqual(both);
    expect(stayingHelp({ kind: "overdose", language: "en", also: "someone" })).toEqual({
      kind: "overdose",
      language: "en",
    });
  });

  test("an earlier question counts, and the newest one that needs help decides", () => {
    expect(kindIn(["I want to die", "Yes, tonight"])).toBe("crisis");
    expect(kindIn(["Ich bin müde und will mich umbringen", "Ja, heute Nacht"])).toBe(
      "crisis",
    );
    expect(kindIn(["My friend wants to die", "I want to die"])).toBe("crisis");
    expect(kindIn(["How did I sleep?", "And my steps?"])).toBeNull();
    expect(kindIn([])).toBeNull();
  });
});

describe("the fixed answer", () => {
  const numbers = (kind: HelpKind, language: "en" | "de") =>
    helpCopy({ kind, language }).lines.map((line) => line.number);

  test("shows both helps for two dangers, the ambulance first and no number twice", () => {
    for (const language of HELP_LANGUAGES) {
      const shown = (also: "someone" | "violence") =>
        helpCopies({ kind: "emergency", language, also }).map(({ lines }) =>
          lines.map((line) => line.number),
        );
      expect(shown("someone")).toEqual([
        ["144", "112"],
        ["143", "147"],
      ]);
      expect(shown("violence")).toEqual([
        ["144", "112"],
        ["117", "142"],
      ]);
      for (const also of ["someone", "violence"] as const) {
        const help = { kind: "emergency", language, also } as const;
        expect(helpOfSentence(helpSentence(help))).toEqual(help);
      }
    }
  });

  test("names its numbers in the same order in every language, the most urgent first", () => {
    for (const language of HELP_LANGUAGES) {
      expect(numbers("crisis", language)).toEqual(["143", "147", "144", "112"]);
      expect(numbers("someone", language)).toEqual(["144", "112", "143", "147"]);
      expect(numbers("overdose", language)).toEqual(["144", "145", "112", "143", "147"]);
      expect(numbers("emergency", language)).toEqual(["144", "112"]);
      expect(numbers("violence", language)).toEqual(["117", "112", "144", "142"]);
      expect(numbers("unchecked", language)).toEqual(["144", "112", "143", "147"]);
    }
  });

  test("says every number again as plain text, and is known as help after a reload", () => {
    for (const language of HELP_LANGUAGES) {
      for (const kind of [
        "crisis",
        "someone",
        "overdose",
        "emergency",
        "violence",
        "unchecked",
      ] as const) {
        const sentence = helpSentence({ kind, language });
        for (const number of numbers(kind, language)) expect(sentence).toContain(number);
        expect(helpOfSentence(sentence)).toEqual({ kind, language });
      }
    }
    expect(helpOfSentence("That skill isn't offered here.")).toBeNull();
  });
});
