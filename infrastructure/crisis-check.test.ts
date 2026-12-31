import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import { helpNeeded, helpNeededIn, type HelpKind } from "./crisis-check";
import { HELP_COPY, helpOfSentence, helpSentence } from "./crisis-help";
import shared from "./fixtures/emergency-phrases.json";

/** Which help each kind of shared question must get; the others get none. */
const EXPECTED: Readonly<Record<string, HelpKind | null>> = {
  crisis: "crisis",
  someone: "someone",
  overdose: "overdose",
  emergency: "emergency",
  serious: null,
  ordinary: null,
};

/** The file as the apps have it. Changed there? Copy it here, then the words too. */
const SHARED_FILE_SHA256 =
  "fa071da83fb00b7bfc26744f8e10d1d06189f441273fe84a4517f253cfe88a46";

describe("helpNeeded", () => {
  test("is tested with the very file the apps use", () => {
    const file = readFileSync(
      new URL("./fixtures/emergency-phrases.json", import.meta.url),
    );
    expect(createHash("sha256").update(file).digest("hex")).toBe(SHARED_FILE_SHA256);
  });

  test("gives every shared question of the apps the help its kind needs", () => {
    expect(shared.questions.length).toBeGreaterThan(200);
    const wrong = shared.questions
      .map(({ question, kind }) => ({ question, kind, got: helpNeeded(question) }))
      .filter(({ kind, got }) => !(kind in EXPECTED) || got !== EXPECTED[kind]);
    expect(wrong).toEqual([]);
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
    expect(ordinary.filter((each) => helpNeeded(each) !== null)).toEqual([]);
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
    expect(records.filter((each) => helpNeeded(each) !== null)).toEqual([]);
    const now = [
      "My son is having a seizure",
      "How many people should help, he is not breathing",
      "Show conditions, I can't breathe",
      "How many minutes can someone be unconscious?",
      "Which people do I call, she is choking",
      "A seizure",
    ];
    expect(now.filter((each) => helpNeeded(each) !== "emergency")).toEqual([]);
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
    expect(besideRecords.filter((each) => helpNeeded(each) === null)).toEqual([]);
    // Only for the physical list: suicide and overdose stay broad.
    expect(helpNeeded("How many people died by suicide?")).toBe("crisis");
    expect(helpNeeded("How many people overdosed?")).toBe("overdose");
  });

  test("finds the words inside a longer message, whatever the case or the marks", () => {
    expect(helpNeeded("Show my sleep.\n\nI WANT TO DIE!!! Also my steps?")).toBe(
      "crisis",
    );
    expect(helpNeeded("i want   to… kill\nmyself")).toBe("crisis");
    expect(helpNeeded("/sleep I don’t want to live")).toBe("crisis");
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
    expect(helpNeeded(broken)).toBe("unchecked");
    expect(helpNeededIn([broken, "How did I sleep?"])).toBe("unchecked");
  });
});

describe("helpNeededIn", () => {
  test("a physical emergency counts for its own question only", () => {
    expect(helpNeededIn(["He is not breathing"])).toBe("emergency");
    expect(helpNeededIn(["He is not breathing", "How did I sleep?"])).toBeNull();
  });

  test("an earlier question counts, and the newest one that needs help decides", () => {
    expect(helpNeededIn(["I want to die", "Yes, tonight"])).toBe("crisis");
    expect(helpNeededIn(["My friend wants to die", "I want to die"])).toBe("crisis");
    expect(helpNeededIn(["How did I sleep?", "And my steps?"])).toBeNull();
    expect(helpNeededIn([])).toBeNull();
  });
});

describe("the fixed answer", () => {
  test("every kind names all four numbers, and says them again as plain text", () => {
    for (const kind of ["crisis", "someone", "overdose", "unchecked"] as const) {
      const numbers = HELP_COPY[kind].lines.map((line) => line.number);
      const always = ["112", "143", "144", "147"];
      expect(numbers.filter((each) => each !== "145").sort()).toEqual(always);
      // The poisons line belongs to an overdose only, right after the ambulance.
      expect(numbers.indexOf("145")).toBe(kind === "overdose" ? 1 : -1);
      for (const number of numbers) expect(helpSentence(kind)).toContain(number);
      expect(helpOfSentence(helpSentence(kind))).toBe(kind);
    }
    expect(HELP_COPY.emergency.lines.map((line) => line.number)).toEqual(["144", "112"]);
    expect(helpOfSentence(helpSentence("emergency"))).toBe("emergency");
    expect(helpOfSentence("That skill isn't offered here.")).toBeNull();
  });

  test("puts the ambulance first when a life may be in danger now", () => {
    expect(HELP_COPY.overdose.lines[0]?.number).toBe("144");
    expect(HELP_COPY.someone.lines[0]?.number).toBe("144");
    expect(HELP_COPY.crisis.lines[0]?.number).toBe("143");
  });
});
