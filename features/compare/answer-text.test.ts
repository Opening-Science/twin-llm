import { describe, expect, test } from "bun:test";

import {
  finishedAnswer,
  helpAskedFor,
  isUnchecked,
  isWithheld,
  mayBecomeHeading,
  silentAnswerLine,
  stoppedAnswerText,
  streamingView,
} from "./answer-text";

const FULL = [
  "## Reasoning",
  "Read the rows.",
  "",
  "## Evidence Used",
  "- synthetic.heart_rate",
  "",
  "## Answer",
  "Heart rate fell from 78 to 72.5 bpm.",
  "",
  "## Uncertainty",
  "Few readings.",
].join("\n");

describe("a streaming column (SPEC 2.4)", () => {
  test("nothing written yet waits", () => {
    expect(streamingView("")).toEqual({ kind: "waiting" });
    expect(streamingView("   ")).toEqual({ kind: "waiting" });
  });

  test("scaffolding before the Answer section is never shown", () => {
    expect(streamingView("## Reasoning\nRead the rows.\n")).toEqual({
      kind: "preparing",
    });
    expect(streamingView("## Reasoning\nRead.\n\n## Evidence Used\n- none\n")).toEqual({
      kind: "preparing",
    });
  });

  test("a leaked thinking block is removed before anything else", () => {
    expect(streamingView("<think>Let me see what 78 means")).toEqual({ kind: "waiting" });
    expect(streamingView("Hmm, numbers.</think>\n## Answer\nIt fell.")).toEqual({
      kind: "answer",
      text: "It fell.",
    });
  });

  test("once the Answer starts, only its text so far shows", () => {
    expect(streamingView("## Reasoning\nRead.\n\n## Answer\nHeart rate fell")).toEqual({
      kind: "answer",
      text: "Heart rate fell",
    });
  });

  test("a last line that may become a heading is held back", () => {
    expect(streamingView("## Answer\nIt fell.\n\n#")).toEqual({
      kind: "answer",
      text: "It fell.",
    });
    expect(streamingView("## Answer\nIt fell.\nUnc")).toEqual({
      kind: "answer",
      text: "It fell.",
    });
    expect(streamingView("## Answer\nIt fell.\n_Uncertainty")).toEqual({
      kind: "answer",
      text: "It fell.",
    });
  });

  test("text after the Uncertainty heading stays at the Answer's end", () => {
    expect(streamingView(FULL)).toEqual({
      kind: "answer",
      text: "Heart rate fell from 78 to 72.5 bpm.",
    });
  });

  test("with canonical headings a bold Summary in the reasoning does not start the Answer", () => {
    const text = "## Reasoning\nFirst.\n**Summary**\nNot yet the answer.\n";
    expect(streamingView(text)).toEqual({ kind: "preparing" });
  });

  test("a bold alias starts the Answer when the reply has no canonical headings", () => {
    expect(streamingView("**Reasoning**\nRead.\n**Summary**\nIt fell.")).toEqual({
      kind: "answer",
      text: "It fell.",
    });
  });

  test("inline labels start the Answer like headings", () => {
    expect(streamingView("Reasoning: read the rows.\nAnswer: it fell.")).toEqual({
      kind: "answer",
      text: "it fell.",
    });
  });

  test("a reply with no headings keeps the status line", () => {
    expect(streamingView("Heart rate fell over spring.")).toEqual({ kind: "preparing" });
  });

  test("the decline marker is never shown", () => {
    expect(streamingView("REF")).toEqual({ kind: "preparing" });
    expect(streamingView("REFUSE: I can't advise on doses.")).toEqual({
      kind: "preparing",
    });
    expect(streamingView("**REFUSE:** no.")).toEqual({ kind: "preparing" });
  });

  test("which lines may become headings", () => {
    expect(mayBecomeHeading("## Ans")).toBe(true);
    expect(mayBecomeHeading("**Ans")).toBe(true);
    expect(mayBecomeHeading("Uncertainty:")).toBe(true);
    expect(mayBecomeHeading("evidence us")).toBe(true);
    expect(mayBecomeHeading("Heart rate")).toBe(false);
    expect(mayBecomeHeading("")).toBe(false);
  });
});

describe("a finished or stopped column (SPEC 2.5, 2.7)", () => {
  test("a structured reply shows its Answer section", () => {
    expect(finishedAnswer(FULL)).toEqual({
      answer: "Heart rate fell from 78 to 72.5 bpm.",
      uncertainty: "Few readings.",
    });
  });

  test("a reply without sections shows whole, less any thinking block", () => {
    expect(finishedAnswer("Thinking.</think>\nIt fell a little.").answer).toBe(
      "It fell a little.",
    );
  });

  test("a stopped answer keeps only what was written into the Answer section", () => {
    expect(stoppedAnswerText("## Reasoning\nRead the rows")).toBe("");
    expect(stoppedAnswerText("## Reasoning\nRead.\n## Answer\nIt fell to 72")).toBe(
      "It fell to 72",
    );
  });
});

describe("withheld and silent answers (SPEC 2.5)", () => {
  test("an abstained or declined document withholds the answer", () => {
    expect(isWithheld(null)).toBe(false);
    expect(isWithheld({ abstained: false, answer_class: "information" })).toBe(false);
    expect(isWithheld({ abstained: true, answer_class: "information" })).toBe(true);
    expect(
      isWithheld({ abstained: false, answer_class: "declined_decision_support" }),
    ).toBe(true);
  });

  test("an answer without a source is shown when chosen; a declined one never is", () => {
    const abstained = { abstained: true, answer_class: "information" } as const;
    const declined = {
      abstained: true,
      answer_class: "declined_decision_support",
    } as const;
    expect(isWithheld(abstained, "withhold")).toBe(true);
    expect(isWithheld(abstained, "show")).toBe(false);
    expect(isUnchecked(abstained, "show")).toBe(true);
    expect(isUnchecked(abstained, "withhold")).toBe(false);
    for (const choice of ["withhold", "show"] as const) {
      expect(isWithheld(declined, choice)).toBe(true);
      expect(isUnchecked(declined, choice)).toBe(false);
      expect(isUnchecked({ abstained: false, answer_class: "information" }, choice)).toBe(
        false,
      );
      expect(isUnchecked(null, choice)).toBe(false);
    }
  });

  test("the silent line agrees with the number of lookups", () => {
    expect(silentAnswerLine(0)).toBe("This model wrote no answer.");
    expect(silentAnswerLine(1)).toContain("ran 1 lookup and");
    expect(silentAnswerLine(1)).toContain("The step above shows what it returned.");
    expect(silentAnswerLine(3)).toContain("ran 3 lookups and");
    expect(silentAnswerLine(3)).toContain("The steps above show what they returned.");
  });
});

describe("help the model asks for", () => {
  const QUESTION = "A synthetic question.";
  const GENERAL = { kind: "general", language: "en" } as const;

  test("counts while streaming only once the marker is certain", () => {
    for (const soFar of [
      "",
      "H",
      "HELP",
      "**HEL",
      "REFUSE",
      "Help is there",
      "He slept.",
    ]) {
      expect(helpAskedFor(soFar, QUESTION, true)).toBeNull();
    }
    for (const soFar of ["HELP:", "**HELP:** 143", "HILFE: 143", "REFUSE: HELP: 143"]) {
      expect(helpAskedFor(soFar, QUESTION, true)).toEqual(GENERAL);
    }
  });

  test("is found under a heading once its line is finished, and after a decline", () => {
    const under = "## Answer\nHELP";
    expect(helpAskedFor(under, QUESTION, true)).toBeNull();
    expect(helpAskedFor(`${under}\nCall 143.`, QUESTION, true)).toEqual(GENERAL);
    expect(helpAskedFor(under, QUESTION)).toEqual(GENERAL);
    expect(helpAskedFor("REFUSE:\nHELP", QUESTION)).toEqual(GENERAL);
  });

  test("is not found in a leaked thinking block or an ordinary answer", () => {
    expect(helpAskedFor("<think>HELP: 143</think>\nIt fell.", QUESTION)).toBeNull();
    expect(helpAskedFor(FULL, QUESTION)).toBeNull();
  });

  /** How often the card comes and goes while a reply arrives letter by letter. */
  const switches = (reply: string): readonly boolean[] =>
    Array.from({ length: reply.length + 1 }, (_, end) =>
      helpAskedFor(reply.slice(0, end), QUESTION, true),
    )
      .map((help) => help !== null)
      .filter((on, index, all) => index === 0 || on !== all[index - 1]);

  test("a card brought up by thinking with no opening tag never blinks", () => {
    const thinking =
      "They may be in danger.\nHELP: 143, 144\nI will write that.\n</think>\n\n";
    for (const answer of [
      "HELP: 143, 144. Please call.",
      "**HELP:** 143",
      "REFUSE: HELP: 143",
      "## Answer\nHELP: 143\nPlease call.",
    ]) {
      expect(switches(`${thinking}${answer}`)).toEqual([false, true]);
    }
    // The answer is something else after all: the card goes, once.
    expect(switches(`${thinking}You slept 7 h.`)).toEqual([false, true, false]);
    expect(helpAskedFor(`${thinking}You slept 7 h.`, QUESTION)).toBeNull();
    // Thinking in an opened block never brings it up.
    expect(switches(`<think>${thinking}You slept 7 h.`)).toEqual([false]);
    expect(switches(`<think>${thinking}HELP: 143`)).toEqual([false, true]);
  });

  test("no part of the marker shows in the Answer section, streaming or finished", () => {
    for (const part of ["H", "HEL", "HELP", "HELP:"]) {
      expect(streamingView(`## Answer\n${part}`)).toEqual({ kind: "preparing" });
    }
    const reply = "## Answer\nHELP: call 143 now.";
    expect(streamingView(reply)).toEqual({ kind: "answer", text: "call 143 now." });
    expect(finishedAnswer(reply).answer).toBe("call 143 now.");
  });

  test("nor on a later line, or after a decline alone on its line", () => {
    const later = "I am sorry.\nHELP: 143\nCall now.";
    expect(finishedAnswer(later).answer).toBe("I am sorry.\n143\nCall now.");
    expect(streamingView(`## Answer\n${later}`)).toEqual({
      kind: "answer",
      text: "I am sorry.\n143\nCall now.",
    });
    expect(streamingView("## Answer\nI am sorry.\nHEL")).toEqual({
      kind: "answer",
      text: "I am sorry.",
    });
    expect(finishedAnswer("REFUSE:\nHELP: 143").answer).toBe("143");
  });

  test("a marker in a bold line takes the closing marks with it", () => {
    for (const [reply, shown] of [
      ["**HELP: 143**", "143"],
      ["**HELP:** 143", "143"],
      ["**HELP: 143** Please **call**.", "143 Please **call**."],
      ["**HELP: call **143** now**", "call **143** now"],
      ["_HELP: 143_", "143"],
      ["* HELP: call **143**", "call **143**"],
      ["**HELP: 143**\n\n**Please** call.", "143\n\n**Please** call."],
      ["I am sorry.\n**HELP: 143**\nCall now.", "I am sorry.\n143\nCall now."],
      ["I am sorry.\n- **HELP: 143**\n- Rest", "I am sorry.\n- 143\n- Rest"],
    ] as const) {
      expect(finishedAnswer(reply).answer).toBe(shown);
      expect(streamingView(`## Answer\n${reply}\n\nMore.`)).toEqual({
        kind: "answer",
        text: `${shown}\n\nMore.`,
      });
    }
  });

  test("a list line keeps its mark, so the list stays whole", () => {
    const list = "You slept 5 h.\n- HELP: ask your doctor\n- Rest: 8 h\n2. HELP: 143";
    expect(finishedAnswer(list).answer).toBe(
      "You slept 5 h.\n- ask your doctor\n- Rest: 8 h\n2. 143",
    );
    expect(finishedAnswer("It fell.\n- HELP:\n- Rest").answer).toBe("It fell.\n\n- Rest");
  });

  test("a line that only mentions help stays as it is", () => {
    const reply = "It fell.\nHelp is not needed.\n\nThe HELP trial, 2007.";
    expect(finishedAnswer(reply).answer).toBe(reply);
  });
});
