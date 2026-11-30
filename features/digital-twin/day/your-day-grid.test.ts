import { describe, expect, test } from "bun:test";

import { fillRows } from "./your-day-grid";

describe("fillRows", () => {
  test("the default day fills three rows of three: stages and score; the nightly pair, heart rate, steps; both glucose", () => {
    expect(fillRows([2, 1, 1, 1, 1, 1, 1], 3)).toEqual([2, 1, 1, 1, 1, 1, 2]);
  });

  test("a card that no longer fits moves down, and the one before closes the row", () => {
    expect(fillRows([2, 2, 1, 2, 1, 1, 1], 2)).toEqual([2, 2, 2, 2, 1, 1, 2]);
  });

  test("the last card closes its row", () => {
    expect(fillRows([2, 2, 1], 5)).toEqual([2, 2, 1]);
    expect(fillRows([2, 2], 5)).toEqual([2, 3]);
  });

  test("a wish wider than the grid takes the whole row", () => {
    expect(fillRows([3, 1], 2)).toEqual([2, 2]);
  });

  test("a card with a single reading never takes the wide cell; the one before it does", () => {
    const sparse = new Set([6]);
    expect(fillRows([2, 1, 1, 1, 1, 1, 1], 3, (i) => !sparse.has(i))).toEqual([
      2, 1, 1, 1, 1, 2, 1,
    ]);
  });

  test("a row of sparse cards still closes, at its last card", () => {
    expect(fillRows([1, 1], 3, () => false)).toEqual([1, 2]);
  });

  test("nothing to place, nothing to span", () => {
    expect(fillRows([], 5)).toEqual([]);
  });
});
