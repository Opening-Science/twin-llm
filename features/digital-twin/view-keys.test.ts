import { describe, expect, test } from "bun:test";

import {
  isResetKey,
  type KeyLike,
  onFullScreenChange,
  viewEscapeCloses,
  viewPlacement,
} from "./view-keys";

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  defaultPrevented: false,
  ...extra,
});
const PAGE = { typing: false, inLayer: false };

describe("isResetKey", () => {
  test("R or r alone resets", () => {
    expect(isResetKey(key("r"), PAGE)).toBe(true);
    expect(isResetKey(key("R", { shiftKey: true }), PAGE)).toBe(true);
  });
  test("never with a modifier, while typing, held down or already handled", () => {
    expect(isResetKey(key("r", { metaKey: true }), PAGE)).toBe(false);
    expect(isResetKey(key("r", { ctrlKey: true }), PAGE)).toBe(false);
    expect(isResetKey(key("r", { altKey: true }), PAGE)).toBe(false);
    expect(isResetKey(key("r"), { typing: true, inLayer: false })).toBe(false);
    expect(isResetKey(key("r", { repeat: true }), PAGE)).toBe(false);
    expect(isResetKey(key("r", { defaultPrevented: true }), PAGE)).toBe(false);
    expect(isResetKey(key("t"), PAGE)).toBe(false);
  });
});

describe("viewEscapeCloses", () => {
  test("Escape on the page closes View", () => {
    expect(viewEscapeCloses(key("Escape"), PAGE, false)).toBe(true);
  });
  test("a dialog, popover, part card or pick takes Escape first", () => {
    expect(viewEscapeCloses(key("Escape"), { typing: false, inLayer: true }, false)).toBe(
      false,
    );
    expect(viewEscapeCloses(key("Escape"), PAGE, true)).toBe(false);
    expect(viewEscapeCloses(key("Escape", { defaultPrevented: true }), PAGE, false)).toBe(
      false,
    );
  });
  test("other keys do nothing", () => {
    expect(viewEscapeCloses(key("Enter"), PAGE, false)).toBe(false);
  });
});

describe("viewPlacement", () => {
  const at = (over: Partial<Parameters<typeof viewPlacement>[0]>) =>
    viewPlacement({ open: true, hero: true, belowLg: false, fullScreen: false, ...over });
  test("closed, or in full screen, View is nowhere", () => {
    expect(at({ open: false })).toBe("none");
    expect(at({ fullScreen: true })).toBe("none");
    expect(at({ fullScreen: true, belowLg: true })).toBe("none");
  });
  test("Your Twin turns its panel from lg; a chat card lays View over its panel", () => {
    expect(at({})).toBe("turn");
    expect(at({ hero: false })).toBe("over");
  });
  test("below lg it is the docked sheet, on the page and in chat", () => {
    expect(at({ belowLg: true })).toBe("sheet");
    expect(at({ belowLg: true, hero: false })).toBe("sheet");
  });
});

describe("onFullScreenChange", () => {
  test("entering opens full screen's controls, closes View and focuses Exit", () => {
    expect(onFullScreenChange(true)).toEqual({
      viewOpen: false,
      toolbarOpen: true,
      focus: "exit",
    });
  });
  test("leaving keeps View closed and gives focus back to the View button", () => {
    expect(onFullScreenChange(false)).toEqual({
      viewOpen: false,
      toolbarOpen: false,
      focus: "view",
    });
  });
});
