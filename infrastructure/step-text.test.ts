import { describe, expect, test } from "bun:test";

import { hasHelpMarker } from "./classify-completion";
import { joinStepTexts, stepBreak } from "./step-text";

describe("joinStepTexts", () => {
  test("a step that starts mid-line starts on a new line", () => {
    expect(joinStepTexts(["Let me check.", "HELP: 143"])).toBe(
      "Let me check.\nHELP: 143",
    );
  });

  test("a step without words adds nothing, as a lookup-only step has none", () => {
    expect(joinStepTexts(["Let me check.", "", "HELP: 143"])).toBe(
      "Let me check.\nHELP: 143",
    );
    expect(joinStepTexts(["", "HELP: 143"])).toBe("HELP: 143");
  });

  test("a line break already there is not doubled", () => {
    expect(joinStepTexts(["Let me check.\n", "## Answer\nAll fine."])).toBe(
      "Let me check.\n## Answer\nAll fine.",
    );
  });

  test("one step is its own text", () => {
    expect(joinStepTexts(["## Answer\nAll fine."])).toBe("## Answer\nAll fine.");
    expect(joinStepTexts([])).toBe("");
  });

  test("the help marker opening a later step is found; a small-letter list line is not", () => {
    expect(hasHelpMarker(joinStepTexts(["Let me check.", "HELP: 143"]))).toBe(true);
    expect(hasHelpMarker(joinStepTexts(["Let me check.", "", "HELP: 143"]))).toBe(true);
    expect(hasHelpMarker("Let me check.HELP: 143")).toBe(false);
    expect(
      hasHelpMarker(
        joinStepTexts([
          "I'll look up your sleep.",
          "## Answer\nYou slept 7 h.\n- Help: ask your doctor if it stays low.",
        ]),
      ),
    ).toBe(false);
    expect(
      hasHelpMarker(
        joinStepTexts(["I'll look up your sleep.", "Help: ask your doctor."]),
      ),
    ).toBe(false);
  });
});

describe("stepBreak", () => {
  test("adds the same line break as joinStepTexts, only after a step ended", () => {
    expect(stepBreak("Let me check.", true)).toBe("\n");
    expect(stepBreak("Let me check.", false)).toBe("");
    expect(stepBreak("", true)).toBe("");
    expect(stepBreak("Let me check.\n", true)).toBe("");
  });
});
