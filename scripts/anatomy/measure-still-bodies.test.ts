import { describe, expect, test } from "bun:test";

import { footLine } from "./measure-still-bodies";

/** A straight foot of 21 points from the heel, turned out by `deg` on one side. */
const foot = (deg: number, side: 1 | -1) =>
  Array.from({ length: 21 }, (_, i) => {
    const along = i / 100;
    const turn = (deg * Math.PI) / 180;
    return [side * (0.1 + along * Math.sin(turn)), 0, along * Math.cos(turn)] as const;
  });

describe("footLine", () => {
  test("reads each foot's turn and how far out its toes are", () => {
    const both = [...foot(20, 1), ...foot(5, -1)];
    expect(footLine(both, 1).outDeg).toBeCloseTo(20, 5);
    expect(footLine(both, -1).outDeg).toBeCloseTo(5, 5);
    expect(footLine(both, 1).toe).toBeGreaterThan(footLine(both, -1).toe);
  });
});
