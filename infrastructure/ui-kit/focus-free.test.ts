import { afterEach, describe, expect, test } from "bun:test";

import { focusIfFree, focusIsFree } from "./focus-free";

const realDocument = Reflect.get(globalThis, "document");
afterEach(() => Reflect.set(globalThis, "document", realDocument));

/** A stand-in for the page: which element has focus now. */
const page = (activeTag: string | null) =>
  Reflect.set(globalThis, "document", {
    activeElement: activeTag === null ? null : { tagName: activeTag },
  });

const target = () => {
  const seen = { focused: 0 };
  return {
    seen,
    element: { focus: () => (seen.focused += 1) } as unknown as HTMLElement,
  };
};

describe("handing focus on only when it is free", () => {
  test("free after the Undo or answer button went away, or with no focus at all", () => {
    expect(focusIsFree({ tagName: "BODY" })).toBe(true);
    expect(focusIsFree(null)).toBe(true);
    expect(focusIsFree({ tagName: "TEXTAREA" })).toBe(false);
    expect(focusIsFree({ tagName: "INPUT" })).toBe(false);
  });

  test('"Note deleted." takes focus when the Undo button had it', () => {
    page("BODY");
    const line = target();
    focusIfFree(line.element);
    expect(line.seen.focused).toBe(1);
  });

  test("typing in another note keeps its place five seconds later", () => {
    page("TEXTAREA");
    const line = target();
    focusIfFree(line.element);
    expect(line.seen.focused).toBe(0);
  });

  test("a chip's answer leaves focus alone while someone types in the ask box", () => {
    page("TEXTAREA");
    const chip = target();
    focusIfFree(chip.element);
    expect(chip.seen.focused).toBe(0);
    page(null);
    focusIfFree(chip.element);
    expect(chip.seen.focused).toBe(1);
  });
});
