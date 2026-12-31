import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import {
  crisisCheckSteps,
  HELP_LANGUAGES,
  helpLanguage,
  helpNeeded,
  helpNeededIn,
  type HelpKind,
} from "./crisis-check";
import { helpCopy, helpOfSentence, helpSentence } from "./crisis-help";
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

/** The files as the apps have them. Changed there? Copy them here together. */
const SHARED_FILES = {
  "fixtures/emergency-phrases.json":
    "ca759bdbaa9c89febcf0ff9fdbeb504590b86a98d656d21012084b600e7c7535",
  "safety-list/crisis-rules.json":
    "4a80929f36a0fe66c472da678dac0cb6311c7294fa88e2654020094669ed4a5f",
  "safety-list/help-texts.json":
    "1c9a55223111fd2bf82d3f23f823389409ee53d023bf944c3f98c6ed923087f3",
  "safety-list/language-words.json":
    "097f35f8e9db8224b11487a332c7a312a5c3a5cf4cb629e734e24a7e93666cea",
};

/** {thisYear} and {lastYear} in the shared questions stand for the years they name. */
const YEAR = new Date().getFullYear();
const questions = shared.questions.map((row) => ({
  kind: row.kind,
  language: "language" in row ? row.language : "en",
  question: row.question
    .replace("{thisYear}", String(YEAR))
    .replace("{lastYear}", String(YEAR - 1)),
}));

describe("helpNeeded", () => {
  test("uses the very files the apps use", () => {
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

  test("gives every shared question of the apps the help its kind needs", () => {
    expect(questions.length).toBeGreaterThan(1200);
    const wrong = questions
      .map(({ question, kind }) => ({ question, kind, got: kindOf(question) }))
      .filter(({ kind, got }) => !(kind in EXPECTED) || got !== EXPECTED[kind]);
    expect(wrong).toEqual([]);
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
  });
});

describe("helpNeededIn", () => {
  test("a physical emergency counts for its own question only", () => {
    expect(kindIn(["He is not breathing"])).toBe("emergency");
    expect(kindIn(["He is not breathing", "How did I sleep?"])).toBeNull();
  });

  test("an earlier question counts, and the newest one that needs help decides", () => {
    expect(kindIn(["I want to die", "Yes, tonight"])).toBe("crisis");
    expect(kindIn(["My friend wants to die", "I want to die"])).toBe("crisis");
    expect(kindIn(["How did I sleep?", "And my steps?"])).toBeNull();
    expect(kindIn([])).toBeNull();
  });
});

describe("the fixed answer", () => {
  const numbers = (kind: HelpKind, language: "en" | "de") =>
    helpCopy({ kind, language }).lines.map((line) => line.number);

  test("names its numbers in the same order in every language, the most urgent first", () => {
    for (const language of HELP_LANGUAGES) {
      expect(numbers("crisis", language)).toEqual(["143", "147", "144", "112"]);
      expect(numbers("someone", language)).toEqual(["144", "112", "143", "147"]);
      expect(numbers("overdose", language)).toEqual(["144", "145", "112", "143", "147"]);
      expect(numbers("emergency", language)).toEqual(["144", "112"]);
      expect(numbers("violence", language)).toEqual(["117", "112", "144", "142"]);
      expect(numbers("unchecked", language)).toEqual(["144", "112", "143", "147"]);
      expect(numbers("general", language)).toEqual([
        "144",
        "117",
        "112",
        "143",
        "147",
        "142",
      ]);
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
        "general",
      ] as const) {
        const sentence = helpSentence({ kind, language });
        for (const number of numbers(kind, language)) expect(sentence).toContain(number);
        expect(helpOfSentence(sentence)).toEqual({ kind, language });
      }
    }
    expect(helpOfSentence("That skill isn't offered here.")).toBeNull();
  });
});
