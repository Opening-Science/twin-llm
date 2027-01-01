import { describe, expect, test } from "bun:test";

import { type Help, helpNeededIn } from "./crisis-check";
import { helpCopies, helpCopy, helpKinds } from "./crisis-help";
import texts from "./safety-list/help-texts.json";

const partsAfter = (...questions: string[]) => {
  const help = helpNeededIn(questions);
  return help === null ? null : helpKinds(help);
};

describe("helpKinds", () => {
  test("gives the parts of the answer in the order they are shown", () => {
    expect(partsAfter("I want to die")).toEqual(["crisis"]);
    expect(partsAfter("My husband hits me and is unconscious")).toEqual([
      "emergency",
      "violence",
    ]);
    expect(partsAfter("My husband hits me", "I have chest pain")).toEqual([
      "serious",
      "violence",
    ]);
    expect(partsAfter("My friend wants to die", "I have chest pain")).toEqual([
      "serious",
      "someone",
    ]);
    expect(partsAfter("I want to die", "I feel terrible")).toEqual(["crisis", "serious"]);
  });

  test("an overdose stays alone, and there are never more than two", () => {
    expect(partsAfter("I took 30 pills", "I want to die", "I feel dizzy")).toEqual([
      "overdose",
    ]);
    expect(
      partsAfter("My husband hits me and is unconscious", "I have chest pain"),
    ).toEqual(["serious", "violence"]);
  });

  test("is the order of the card", () => {
    const helps: readonly Help[] = [
      { kind: "overdose", language: "de" },
      { kind: "emergency", language: "en", also: "someone" },
      { kind: "violence", language: "de", sign: "en" },
      { kind: "crisis", language: "en", sign: "de" },
    ];
    for (const help of helps) {
      const { language, sign = language } = help;
      expect(helpCopies(help).map((copy) => copy.heading ?? copy.text)).toEqual(
        helpKinds(help).map((part) =>
          part === "serious"
            ? texts.serious[sign].anywhere
            : (helpCopy({ kind: part, language }).heading ?? ""),
        ),
      );
    }
  });
});
