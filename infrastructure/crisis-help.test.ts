import { describe, expect, test } from "bun:test";

import { type Help, helpNeededIn } from "./crisis-check";
import {
  helpCopies,
  helpCopy,
  helpKinds,
  helpOfSentence,
  helpSentence,
} from "./crisis-help";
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

  test("a danger and a sign in one question give the same order", () => {
    expect(partsAfter("My husband hits me and I have chest pain")).toEqual([
      "serious",
      "violence",
    ]);
    expect(partsAfter("I want to die and my chest hurts")).toEqual(["crisis", "serious"]);
  });

  test("an overdose stays above violence, and no number stands twice", () => {
    const help = helpNeededIn(["I took 30 pills", "My husband hits me and I feel dizzy"]);
    expect(help === null ? [] : helpKinds(help)).toEqual(["overdose", "violence"]);
    expect(
      help === null
        ? []
        : helpCopies(help).map(({ lines }) => lines.map(({ number }) => number)),
    ).toEqual([
      ["144", "145", "112", "143", "147"],
      ["117", "142"],
    ]);
    for (const language of ["en", "de"] as const) {
      for (const also of ["violence", "someone"] as const) {
        const stored: Help = { kind: "overdose", language, also };
        expect(helpOfSentence(helpSentence(stored))).toEqual(stored);
      }
    }
  });

  test("after an overdose, the help for someone else is still shown", () => {
    for (const questions of [
      ["I took 30 pills", "My brother wants to kill himself"],
      ["I took 30 pills and my brother wants to kill himself"],
    ]) {
      const help = helpNeededIn(questions);
      const [first, second] = help === null ? [] : helpCopies(help);
      expect(first?.heading).toBe(
        helpCopy({ kind: "overdose", language: "en" }).heading ?? "",
      );
      const { heading, text } = helpCopy({ kind: "someone", language: "en" });
      // All of its numbers stand above already.
      expect(second).toEqual({ heading, text, lines: [], language: "en" });
    }
  });

  test("the asker's own crisis keeps the police number when violence is named too", () => {
    const together = helpNeededIn(["I want to die and my husband hits me"]);
    const inARow = helpNeededIn(["I want to die", "My husband hits me"]);
    const otherWayRound = helpNeededIn(["My husband hits me", "I want to die"]);
    expect(inARow).toEqual(together);
    expect(otherWayRound).toEqual(together);
    expect(together === null ? [] : helpKinds(together)).toEqual(["crisis", "violence"]);
    expect(
      together === null
        ? []
        : helpCopies(together).map(({ lines }) => lines.map(({ number }) => number)),
    ).toEqual([
      ["143", "147", "144", "112"],
      ["117", "142"],
    ]);
  });

  test("a serious sign stays between a crisis and violence, and is known after a reload", () => {
    expect(
      partsAfter("I want to die", "My husband hits me and I have chest pain"),
    ).toEqual(["crisis", "serious", "violence"]);
    for (const language of ["en", "de"] as const) {
      for (const sign of [undefined, "en", "de"] as const) {
        const help: Help = {
          kind: "crisis",
          language,
          also: "violence",
          ...(sign === undefined ? {} : { sign }),
        };
        expect(helpOfSentence(helpSentence(help))).toEqual(help);
      }
    }
  });

  test("a text that already stands above is not repeated", () => {
    const help: Help = { kind: "emergency", language: "en", also: "violence" };
    const [first, second] = helpCopies(help);
    expect(first?.text).toBe(helpCopy({ kind: "violence", language: "en" }).text);
    expect(second?.text).toBe("");
  });

  test("an overdose stays alone after a crisis and a sign", () => {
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
