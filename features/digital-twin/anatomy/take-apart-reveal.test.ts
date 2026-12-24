import { describe, expect, test } from "bun:test";

import { revealShift } from "./take-apart-reveal";

describe("revealShift: the slider on screen, clear of the pinned stage", () => {
  const area = { top: 578, bottom: 900 };

  test("already inside: no scroll", () => {
    expect(revealShift({ top: 700, bottom: 760 }, area)).toBe(0);
  });

  test("under the pinned stage: scrolls up the page's content by the overlap", () => {
    expect(revealShift({ top: 540, bottom: 600 }, area)).toBe(540 - 586);
  });

  test("below the bottom edge (cut by the panel's box): scrolls down", () => {
    expect(revealShift({ top: 870, bottom: 930 }, area)).toBe(930 - 892);
  });

  test("taller than the room: its top is shown", () => {
    expect(revealShift({ top: 700, bottom: 1300 }, area)).toBe(700 - 586);
  });
});
