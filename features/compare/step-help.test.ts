import { describe, expect, test } from "bun:test";

import type { UIMessage } from "ai";

import { textOf } from "./answer-stream";
import { helpAskedFor } from "./answer-text";

type Part = UIMessage["parts"][number];

const QUESTION = "A synthetic question.";
const GENERAL = { kind: "general", language: "en" } as const;

const lookup = (id: string): Part =>
  ({
    type: "tool-trend",
    toolCallId: id,
    state: "output-available",
    input: {},
    output: {},
  }) as unknown as Part;

/** The parts the browser gets for steps that each write `texts[i]`, a lookup between them. */
const partsOf = (texts: readonly string[]): Part[] =>
  texts.flatMap((words, index) => [
    { type: "step-start" } as Part,
    ...(words === "" ? [] : [{ type: "text", text: words } as Part]),
    ...(index < texts.length - 1 ? [lookup(`c${index}`)] : []),
  ]);

/** The server's stored text for the same steps (`wholeText`). */
const STORED = "Let me check.\nHELP: 143, 144, 112.";

describe("a help marker opening a later step, in the browser", () => {
  test("the browser joins the steps as the server stores them", () => {
    expect(textOf(partsOf(["Let me check.", "HELP: 143, 144, 112."]))).toBe(STORED);
    expect(textOf(partsOf(["Let me check.", "", "HELP: 143, 144, 112."]))).toBe(STORED);
  });

  test("parts without step marks are joined as before", () => {
    expect(
      textOf([
        { type: "text", text: "Looking. " } as Part,
        { type: "text", text: "Done." } as Part,
      ]),
    ).toBe("Looking. Done.");
  });

  test("live: the card shows once the next line begins or the reply ends", () => {
    const writing = textOf(partsOf(["Let me check.", "HELP: 143, 144, 112."]));
    expect(helpAskedFor(writing, QUESTION, true)).toBeNull();
    const live = textOf(partsOf(["Let me check.", "HELP: 143, 144, 112.\nGet"]));
    expect(helpAskedFor(live, QUESTION, true)).toEqual(GENERAL);
    const ended = textOf(partsOf(["Let me check.", "", "HELP: 143, 144, 112."]));
    expect(helpAskedFor(ended, QUESTION, false)).toEqual(GENERAL);
  });

  test("after a reload: the stored text still asks for the card", () => {
    expect(helpAskedFor(STORED, QUESTION)).toEqual(GENERAL);
  });

  test("an ordinary answer in two steps with a small-letter help line stays ordinary", () => {
    const text = textOf(
      partsOf([
        "I'll look up your HbA1c.",
        "## Answer\nYour HbA1c was 5.4 %.\n- Help: ask your doctor if it rises.",
      ]),
    );
    expect(helpAskedFor(text, QUESTION, true)).toBeNull();
    expect(helpAskedFor(text, QUESTION, false)).toBeNull();
  });
});
