import { describe, expect, test } from "bun:test";

import { gestureOf, keyGesture, step } from "./recap-steps";

const tap = (x: number) => ({ dx: 0, dy: 0, held: false, x, width: 390 });

describe("gestureOf", () => {
  test("a tap on the left third goes back, anywhere else goes on", () => {
    expect(gestureOf(tap(40))).toBe("back");
    expect(gestureOf(tap(200))).toBe("next");
    expect(gestureOf(tap(380))).toBe("next");
  });

  test("a hold only pauses: letting go turns nothing", () => {
    expect(gestureOf({ ...tap(300), held: true })).toBe("none");
  });

  test("a drag down closes; a sideways swipe turns the card", () => {
    expect(gestureOf({ ...tap(200), dy: 140, dx: 10 })).toBe("close");
    expect(gestureOf({ ...tap(200), dx: -100 })).toBe("next");
    expect(gestureOf({ ...tap(200), dx: 100 })).toBe("back");
  });

  test("a small wobble is neither a tap nor a swipe", () => {
    expect(gestureOf({ ...tap(200), dx: 30 })).toBe("none");
  });
});

describe("keyGesture and step", () => {
  test("arrows turn, Escape closes, Space pauses", () => {
    expect(keyGesture("ArrowRight")).toBe("next");
    expect(keyGesture("ArrowLeft")).toBe("back");
    expect(keyGesture("Escape")).toBe("close");
    expect(keyGesture(" ")).toBe("pause");
    expect(keyGesture("a")).toBe("none");
  });

  test("the story stops at both ends", () => {
    expect(step(0, 5, "back")).toBe(0);
    expect(step(4, 5, "next")).toBe(4);
    expect(step(2, 5, "next")).toBe(3);
    expect(step(2, 5, "close")).toBe(2);
  });
});

describe("speed and hidden numbers", () => {
  test("the speed button steps 1×, 1.5×, 0.75× and round again", async () => {
    const { nextSpeed } = await import("./recap-steps");
    expect(nextSpeed(1)).toBe(1.5);
    expect(nextSpeed(1.5)).toBe(0.75);
    expect(nextSpeed(0.75)).toBe(1);
  });

  test("hidden numbers keep the words and drop every digit", async () => {
    const { maskNumbers } = await import("./recap-steps");
    expect(maskNumbers("5 of 7 nights over 7 h")).toBe("• of • nights over • h");
    expect(maskNumbers("10,080 steps")).toBe("••,••• steps");
  });
});
