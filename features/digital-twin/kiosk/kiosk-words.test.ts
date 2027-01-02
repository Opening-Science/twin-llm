import { describe, expect, test } from "bun:test";

import { isTwinFocusId } from "@/packages/anatomy/twin-focus";

import {
  FOCUS_WORDS,
  SPOKEN_FOCUS_PREFIX,
  spokenFocus,
  spokenFocusId,
  spokenWords,
} from "./kiosk-words";

describe("the kiosk's organ words", () => {
  test("English questions name the organ", () => {
    expect(spokenFocusId("Show me my heart.")).toBe("heart");
    expect(spokenFocusId("What do the LUNGS do?")).toBe("lung");
    expect(spokenFocusId("show me the kidneys please")).toBe("kidney");
    expect(spokenFocusId("Where are the blood vessels?")).toBe("bloodvasculature");
    expect(spokenFocusId("show me the skin")).toBe("integumentary");
  });

  test("German questions too, with umlauts and ß or without", () => {
    expect(spokenFocusId("Zeig mir mein Herz")).toBe("heart");
    // How the speech service wrote it down in a test.
    expect(spokenFocusId("zeigt mir mein Herz.")).toBe("heart");
    expect(spokenFocusId("Wo ist die Bauchspeicheldrüse?")).toBe("pancreas");
    expect(spokenFocusId("Zeig mir die Blutgefäße")).toBe("bloodvasculature");
    expect(spokenFocusId("die Lungenflügel")).toBe("lung");
    expect(spokenFocusId("Und das Gehirn?")).toBe("brain");
  });

  test("only whole words count, so a word that holds an organ's name lights nothing", () => {
    expect(spokenFocusId("Herzlich willkommen")).toBeNull();
    expect(spokenFocusId("a heartfelt hello")).toBeNull();
    expect(spokenFocusId("Hello, what is this?")).toBeNull();
    expect(spokenFocusId("")).toBeNull();
  });

  test("the first organ named wins", () => {
    expect(spokenFocusId("the liver, then the heart")).toBe("liver");
  });

  test("words are lower case and plain letters", () => {
    expect(spokenWords("Größe, Herz!")).toEqual(["grosse", "herz"]);
  });

  test("every listed focus is one the twin knows, and no word names two", () => {
    const words = Object.entries(FOCUS_WORDS).flatMap(([id, list]) => {
      expect(isTwinFocusId(id)).toBe(true);
      return list ?? [];
    });
    expect(new Set(words).size).toBe(words.length);
    for (const word of words) expect(word).toMatch(/^[a-z]+$/);
  });

  test("a spoken focus lights the organ on its layer, with a fresh id for each question", () => {
    const first = spokenFocus("heart", 1);
    expect(first.id).toBe(`${SPOKEN_FOCUS_PREFIX}1:heart`);
    expect(first.label).toBe("Heart");
    expect(first.depth).toBe(3);
    expect(first.highlights.hra).toEqual({ kind: "groups", ids: ["heart"] });
    expect(spokenFocus("heart", 2).id).not.toBe(first.id);
    expect(spokenFocus("integumentary", 3).depth).toBe(0);
  });
});
