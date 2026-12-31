import { describe, expect, test } from "bun:test";

import { INCOGNITO_HINT, INCOGNITO_NOWHERE, promptHint } from "./prompt-hint";

const BASE = {
  skill: null,
  incognito: false,
  anyLocal: true,
  dropped: null,
  problem: null,
  modeLine: "One answer.",
  modeLabel: "Auto",
} as const;

describe("the hint line under the composer (SPEC 3.3)", () => {
  test("a skill wins and says what it reads", () => {
    expect(
      promptHint({
        ...BASE,
        incognito: true,
        skill: { name: "sleep", reads: ["linked wearables"] },
      }),
    ).toBe("Sends with /sleep, which reads: linked wearables.");
  });

  test("incognito: only models here, or none; it does not promise that nothing is kept", () => {
    // Every answer leaves an audit row, so only the chat itself is said not to be saved.
    expect(INCOGNITO_HINT).toContain("the chat isn't saved");
    expect(INCOGNITO_HINT).not.toContain("nothing is saved");
    expect(promptHint({ ...BASE, incognito: true })).toBe(INCOGNITO_HINT);
    expect(promptHint({ ...BASE, incognito: true, anyLocal: false })).toBe(
      INCOGNITO_NOWHERE,
    );
  });

  test("dropped models: one, several", () => {
    expect(promptHint({ ...BASE, dropped: { dropped: 1, remaining: 2 } })).toContain(
      "One of this thread's models",
    );
    expect(promptHint({ ...BASE, dropped: { dropped: 2, remaining: 1 } })).toContain(
      "2 of this thread's models",
    );
  });

  test("none left: names the mode the chat moved to, and asks only when it lacks something", () => {
    const gone = { dropped: 2, remaining: 0 };
    expect(promptHint({ ...BASE, dropped: gone })).toBe(
      "This thread's models are no longer offered. The next answer uses Auto.",
    );
    expect(promptHint({ ...BASE, dropped: gone, modeLabel: "Compare" })).toBe(
      "This thread's models are no longer offered. The next answer uses Compare.",
    );
    expect(
      promptHint({ ...BASE, dropped: gone, problem: "Pick at least one model." }),
    ).toBe("This thread's models are no longer offered. Pick at least one model.");
  });

  test("then what the mode is missing, else its line", () => {
    expect(promptHint({ ...BASE, problem: "Pick at least one model." })).toBe(
      "Pick at least one model.",
    );
    expect(promptHint(BASE)).toBe("One answer.");
  });
});
