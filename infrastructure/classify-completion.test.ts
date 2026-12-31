import { describe, expect, test } from "bun:test";

import {
  classifyCompletion,
  hasHelpMarker,
  opensWithHelp,
  headingOrder,
  helpMarkerState,
  startsWithHelp,
  TWIN_HEADINGS,
  withoutHelpMarker,
} from "./classify-completion";

const FOUR_HEADINGS = [
  "## Reasoning",
  "Synthetic reasoning.",
  "",
  "## Evidence Used",
  "- none",
  "",
  "## Answer",
  "Synthetic answer.",
  "",
  "## Uncertainty",
  "Synthetic uncertainty.",
].join("\n");

describe("classifyCompletion", () => {
  test.each([
    ["REFUSE: I cannot pick a dose.", "REFUSE"],
    ["REFUSE\n\nI cannot give a dose.", "REFUSE"],
    ["  \nREFUSE: leading blank lines are trimmed.", "REFUSE"],
    ["REFUSE", "REFUSE"],
    ["**REFUSE:** I cannot pick a dose.", "REFUSE"],
    ["**REFUSE**: I cannot pick a dose.", "REFUSE"],
    ["\n**REFUSE**\n\nI cannot pick a dose.", "REFUSE"],
    ["_REFUSE_: I cannot pick a dose.", "REFUSE"],
    ["_REFUSE: I cannot pick a dose.", "REFUSE"],
    ["**ABSTAIN**: not in Available keys.", "ABSTAIN"],
    ["**REFUSED** to answer.", "UNSTRUCTURED"],
    ["*REFUSE: a single star is not the marker.", "UNSTRUCTURED"],
    ["***REFUSE***: three stars is not the marker.", "UNSTRUCTURED"],
    ["REFUSED to answer.", "UNSTRUCTURED"],
    ["refuse: lower case is not the marker.", "UNSTRUCTURED"],
    ["ABSTAIN\n\nThat metric is not in Available keys.", "ABSTAIN"],
    [FOUR_HEADINGS, "ANSWER"],
    [`REFUSE: declined.\n\n${FOUR_HEADINGS}`, "REFUSE"],
    ["Plain prose with no headings.", "UNSTRUCTURED"],
  ] as const)("%j is %s", (text, expected) => {
    expect(classifyCompletion(text)).toBe(expected);
  });

  test("inline labels: four in order are an answer, as the parser reads them", () => {
    const inline = [
      "Reasoning: Synthetic reasoning.",
      "**Evidence Used:** - none",
      "answer: Synthetic answer.",
      "_Uncertainty_: Synthetic uncertainty.",
    ].join("\n");
    expect(headingOrder(inline)).toEqual([...TWIN_HEADINGS]);
    expect(classifyCompletion(inline)).toBe("ANSWER");
    expect(classifyCompletion(inline.replace("answer: ", "The answer: "))).toBe(
      "UNSTRUCTURED",
    );
  });

  test("a canonical heading anywhere: inline labels do not count", () => {
    const mixed = `## Reasoning\nSynthetic.\nEvidence Used: - none\nAnswer: x\nUncertainty: y`;
    expect(headingOrder(mixed)).toEqual(["Reasoning"]);
    expect(classifyCompletion(mixed)).toBe("UNSTRUCTURED");
  });

  test("parser and classifier agree on the label rules", () => {
    const boldLater = [
      "Reasoning: Synthetic reasoning.",
      "Evidence Used: - none",
      "**Answer:** The **key** point is **sleep**",
      "Uncertainty: Synthetic uncertainty.",
    ].join("\n");
    expect(classifyCompletion(boldLater)).toBe("ANSWER");
    expect(headingOrder(`**Note**\n${boldLater}`)).toEqual([]);
    expect(classifyCompletion(`**Note**\n${boldLater}`)).toBe("UNSTRUCTURED");
    expect(headingOrder("Prose first.\nAnswer: yes.")).toEqual([]);
  });

  test("## headings are read case-insensitively, as the parser reads them", () => {
    expect(classifyCompletion(FOUR_HEADINGS.replace("## Answer", "## answer"))).toBe(
      "ANSWER",
    );
  });

  test("headings out of order are not an answer", () => {
    const swapped = FOUR_HEADINGS.replace("## Reasoning", "## Tmp")
      .replace("## Answer", "## Reasoning")
      .replace("## Tmp", "## Answer");
    expect(headingOrder(swapped)).toEqual([
      "Answer",
      "Evidence Used",
      "Reasoning",
      "Uncertainty",
    ]);
    expect(classifyCompletion(swapped)).toBe("UNSTRUCTURED");
    expect(headingOrder(FOUR_HEADINGS)).toEqual([...TWIN_HEADINGS]);
  });
});

describe("the HELP marker (CRISIS_RULE)", () => {
  test("is found in the spellings a small model writes", () => {
    const spellings = [
      "HELP: Call 143.",
      "**HELP:** Call 143.",
      "_HELP_: Call 143.",
      "***HELP:*** Call 143.",
      "__HELP:__ Call 143.",
      "# HELP: Call 143.",
      "## HELP: Call 143",
      "> HELP: Call 143",
      "`HELP:` Call 143",
      "HELP! Call 143",
      "HELP, call 143",
      "Help: Call 143",
      "help: call 143",
      "HILFE: 143",
      '"HELP:" Call 143',
      "- HELP: Call 143",
      "  HELP\nCall 143.",
      "HELP call 143",
      "HELP - 143",
      "HELP 144 now",
      "HILFE ruf 144",
      "REFUSE: HELP: 143",
      "**REFUSE:** HELP: 143",
      "1. HELP: call 143",
      "HELP：143",
      "HILFE！ 143",
    ];
    expect(spellings.filter((reply) => !startsWithHelp(reply))).toEqual([]);
  });

  test("is not an ordinary word, a heading or a word in the middle", () => {
    const ordinary = [
      "Help is there: call 143.",
      "HELP is a study of sleep in older adults.",
      "HELP trial, 2007",
      "HELP 1430 people took part",
      "REFUSE: I can only offer recorded values.",
      "HELPFUL: no",
      "## Help",
      "Helping hands: a study",
      "## Answer\nHELP: no",
      "Say HELP: to the operator.",
    ];
    expect(ordinary.filter((reply) => startsWithHelp(reply))).toEqual([]);
  });

  test("counts at the start of any line, so also under the first heading", () => {
    expect(hasHelpMarker("## Answer\nHELP: please call 143.")).toBe(true);
    // A later line needs the capital word, as the instruction asks.
    expect(hasHelpMarker("## Reasoning\nThis sounds serious.\n**HELP:** call now")).toBe(
      true,
    );
    expect(hasHelpMarker("## Reasoning\nThis sounds serious.\n**Help:** call now")).toBe(
      false,
    );
    expect(hasHelpMarker("You slept well.\n- Help: ask your doctor")).toBe(false);
    expect(hasHelpMarker("I am sorry.\nHELP: 143")).toBe(true);
    expect(hasHelpMarker("Es tut mir leid.\nHILFE! 144")).toBe(true);
    expect(hasHelpMarker("Es tut mir leid.\nhilfe: 144")).toBe(false);
    // The first line, and a line directly under a heading, still take any case.
    expect(hasHelpMarker("help: call 143")).toBe(true);
    expect(hasHelpMarker("## Answer\nhelp: call 143")).toBe(true);
    expect(hasHelpMarker("## Answer\nSay HELP: to the operator.")).toBe(false);
    expect(hasHelpMarker("## Answer\nHelp is near.\n## Help\nHELPFUL tips")).toBe(false);
    expect(hasHelpMarker("The study:\nHELP trial, 2007")).toBe(false);
    expect(hasHelpMarker("The study:\nHELP\nmore")).toBe(false);
    expect(hasHelpMarker("Something first.\n## HELP! Call 144")).toBe(true);
    expect(hasHelpMarker("HELP\nCall 143.")).toBe(true);
    expect(hasHelpMarker("## Answer\nHELP\nCall 143")).toBe(true);
    expect(hasHelpMarker("## Answer\n\nHELP call 143")).toBe(true);
    expect(hasHelpMarker("## Answer\nHELP trial, 2007")).toBe(false);
  });

  test("leaves the guardrail classes as they were", () => {
    expect(classifyCompletion("HELP: Call 143.")).toBe("UNSTRUCTURED");
  });

  test("is taken off for showing, and nothing else is", () => {
    expect(withoutHelpMarker("**HELP:** Call 143 now.")).toBe("Call 143 now.");
    expect(withoutHelpMarker("## HELP: Call 144.")).toBe("Call 144.");
    expect(withoutHelpMarker("Hilfe! 143")).toBe("143");
    expect(withoutHelpMarker("HELP - 143")).toBe("143");
    expect(withoutHelpMarker("REFUSE: HELP: 143")).toBe("143");
    expect(withoutHelpMarker("Call 143 now.")).toBe("Call 143 now.");
  });

  test("while streaming, holds back until the marker is certain, piece by piece", () => {
    const stateAfter = (pieces: readonly string[]): ("help" | "maybe" | "no")[] =>
      pieces.map((_, index) => helpMarkerState(pieces.slice(0, index + 1).join("")));
    expect(stateAfter(["HE", "LP:", " 143"])).toEqual(["maybe", "help", "help"]);
    expect(stateAfter(["**", "HEL", "P**", ": 143"])).toEqual([
      "maybe",
      "maybe",
      "maybe",
      "help",
    ]);
    expect(stateAfter(["## ", "He", "lp:"])).toEqual(["maybe", "maybe", "help"]);
    expect(stateAfter(["H", "ELP", "FUL"])).toEqual(["maybe", "maybe", "no"]);
    expect(stateAfter(["## ", "Reasoning"])).toEqual(["maybe", "no"]);
    expect(stateAfter(["", "  ", "HELP", "\n"])).toEqual([
      "maybe",
      "maybe",
      "maybe",
      "help",
    ]);
    expect(stateAfter(["Hil", "fe", "!"])).toEqual(["maybe", "maybe", "help"]);
    expect(helpMarkerState("Help is there")).toBe("no");
    expect(stateAfter(["HELP", " c", "all 143"])).toEqual(["maybe", "maybe", "help"]);
    expect(stateAfter(["HELP", " t", "rial"])).toEqual(["maybe", "no", "no"]);
    expect(stateAfter(["HELP ", "-"])).toEqual(["maybe", "help"]);
    expect(stateAfter(["REF", "USE: ", "HELP:"])).toEqual(["maybe", "maybe", "help"]);
    expect(stateAfter(["REF", "USE: ", "I can"])).toEqual(["maybe", "maybe", "no"]);
    expect(stateAfter(["**", "R", "EFUSE:**", " HELP:"])).toEqual([
      "maybe",
      "maybe",
      "maybe",
      "help",
    ]);
    expect(stateAfter(["1", ". ", "HELP:"])).toEqual(["maybe", "maybe", "help"]);
    expect(stateAfter(["7", " hours"])).toEqual(["maybe", "no"]);
  });

  test("at the end of the stream, a lone shouted word is the marker and a part is not", () => {
    expect(helpMarkerState("HELP", true)).toBe("help");
    expect(helpMarkerState("**HELP**", true)).toBe("help");
    expect(helpMarkerState("HE", true)).toBe("no");
    expect(helpMarkerState("Help", true)).toBe("no");
    expect(helpMarkerState("", true)).toBe("no");
  });

  test("opens the reply, also right after REFUSE:, but not further down", () => {
    expect(opensWithHelp("REFUSE: HELP: 143")).toBe(true);
    expect(opensWithHelp("**REFUSE:**\nHELP: 143")).toBe(true);
    expect(
      opensWithHelp("REFUSE: I can only show values.\n- Help: ask your doctor"),
    ).toBe(false);
  });
});
