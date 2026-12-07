import { describe, expect, test } from "bun:test";

import { shareFileName, wrapLines } from "./recap-save";

describe("wrapLines", () => {
  const measure = (line: string) => line.length;

  test("fills each line with as many words as fit", () => {
    expect(wrapLines("8 of 10 nights over 7 h", 10, measure)).toEqual([
      "8 of 10",
      "nights",
      "over 7 h",
    ]);
  });

  test("a word longer than the line still gets its own line", () => {
    expect(wrapLines("Unbreakableword ok", 5, measure)).toEqual([
      "Unbreakableword",
      "ok",
    ]);
  });

  test("no words, no lines", () => {
    expect(wrapLines("   ", 10, measure)).toEqual([]);
  });
});

describe("shareFileName", () => {
  test("names the period and the card in plain characters", () => {
    expect(shareFileName("Where you moved", "30d")).toBe(
      "twin-recap-30d-where-you-moved.png",
    );
  });
});
