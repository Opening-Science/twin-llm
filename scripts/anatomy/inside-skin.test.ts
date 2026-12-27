import { describe, expect, test } from "bun:test";

import { insideSkin } from "./inside-skin";

/** A cube from 0 to 1 whose triangles face outward. */
const CUBE = {
  points: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
  triangles: [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7,
    6, 3, 0, 4, 3, 4, 7,
  ],
};

describe("insideSkin", () => {
  test("tells inside from in front, behind and beside", () => {
    const inside = insideSkin(CUBE);
    expect(inside(0.3, 0.6, 0.5)).toBe(true);
    expect(inside(0.3, 0.6, 1.5)).toBe(false);
    expect(inside(0.3, 0.6, -0.5)).toBe(false);
    expect(inside(1.3, 0.6, 0.5)).toBe(false);
  });
});
