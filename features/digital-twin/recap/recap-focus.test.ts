import { describe, expect, test } from "bun:test";

import { cardAnnouncement, takesFocus, trapScope, trappedFocus } from "./recap-focus";

describe("focus stays in the story (review, #1022)", () => {
  test("Tab wraps from the last control to the first, Shift+Tab the other way", () => {
    expect(trappedFocus(5, 4, false)).toBe(0);
    expect(trappedFocus(5, 0, true)).toBe(4);
  });

  test("inside the run, the browser moves focus as usual", () => {
    expect(trappedFocus(5, 2, false)).toBeNull();
    expect(trappedFocus(5, 2, true)).toBeNull();
  });

  test("focus that slipped outside comes back in", () => {
    expect(trappedFocus(5, -1, false)).toBe(0);
    expect(trappedFocus(5, -1, true)).toBe(4);
    expect(trappedFocus(0, -1, false)).toBeNull();
  });

  test("the live region names the card and where it is", () => {
    expect(cardAnnouncement("Heart", 3, 10)).toBe("Heart, 4 of 10");
  });
});

describe("focus follows the person, not the timer (review, #1022)", () => {
  test("a card the person moved to takes focus; one that advanced by itself does not", () => {
    expect(takesFocus(true, false)).toBe(true);
    expect(takesFocus(false, false)).toBe(false);
  });

  test("an auto-advance keeps focus in the card when it was already there", () => {
    expect(takesFocus(false, true)).toBe(true);
  });

  test("Tab stays in an open sheet; with none open, in the story", () => {
    expect(trapScope("sheet", "story")).toBe("sheet");
    expect(trapScope(null, "story")).toBe("story");
  });
});
