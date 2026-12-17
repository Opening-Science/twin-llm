import { describe, expect, test } from "bun:test";

import { rootScale } from "./root-scale";

describe("rootScale", () => {
  test("is 1 at the browser's default root size", () => {
    expect(rootScale("16px")).toBe(1);
  });

  test("is 2 on the booth panel, where the root size doubles", () => {
    expect(rootScale("32px")).toBe(2);
  });

  test("follows sizes in between", () => {
    expect(rootScale("20px")).toBe(1.25);
  });

  test("never draws tighter than the desktop", () => {
    expect(rootScale("12px")).toBe(1);
  });

  test("is 1 when the size cannot be read", () => {
    expect(rootScale("")).toBe(1);
    expect(rootScale(null)).toBe(1);
    expect(rootScale(undefined)).toBe(1);
    expect(rootScale("large")).toBe(1);
  });
});
