import { describe, expect, test } from "bun:test";

import {
  isResetKey,
  type KeyLike,
  onFullScreenChange,
  viewEscapeAction,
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
    expect(isResetKey(key("r"), { typing: false, inLayer: true })).toBe(false);
  });
});

describe("viewEscapeAction", () => {
  const state = { pickShown: false, viewOpen: true, peekOpen: false };
  test("Escape on the page closes View", () => {
    expect(viewEscapeAction(key("Escape"), PAGE, state)).toBe("close-view");
  });
  test("a picked part is cleared first, then View closes", () => {
    expect(viewEscapeAction(key("Escape"), PAGE, { ...state, pickShown: true })).toBe(
      "clear-pick",
    );
    expect(
      viewEscapeAction(key("Escape"), PAGE, {
        ...state,
        pickShown: true,
        viewOpen: false,
      }),
    ).toBe("clear-pick");
  });
  test("a dialog, popover, the part card or the peeking sidebar takes Escape", () => {
    const layer = { typing: false, inLayer: true };
    expect(viewEscapeAction(key("Escape"), layer, state)).toBe("none");
    expect(viewEscapeAction(key("Escape"), PAGE, { ...state, peekOpen: true })).toBe(
      "none",
    );
    expect(viewEscapeAction(key("Escape", { defaultPrevented: true }), PAGE, state)).toBe(
      "none",
    );
  });
  test("with View closed and nothing picked, Escape is left alone", () => {
    expect(viewEscapeAction(key("Escape"), PAGE, { ...state, viewOpen: false })).toBe(
      "none",
    );
    expect(viewEscapeAction(key("Enter"), PAGE, state)).toBe("none");
  });
});

describe("viewPlacement", () => {
  const at = (over: Partial<Parameters<typeof viewPlacement>[0]>) =>
    viewPlacement({ open: true, hero: true, belowLg: false, fullScreen: false, ...over });
  test("closed, or in full screen, View is nowhere", () => {
    expect(at({ open: false })).toBe("none");
    expect(at({ fullScreen: true })).toBe("none");
    expect(at({ fullScreen: true, belowLg: true })).toBe("none");
    // Behind Twin Replay the body stays mounted, out of sight: no sheet over Your Day.
    expect(at({ background: true, belowLg: true })).toBe("none");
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
