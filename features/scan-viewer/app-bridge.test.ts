import { describe, expect, test } from "bun:test";

import { modeOffer, readAppInfo, readDisplaySettingsAnswer } from "./app-bridge";

describe("Mac app bridge", () => {
  test("reads version 1 of the app's note and nothing else", () => {
    expect(readAppInfo({ v: 1, displaySettings: true, builtInScreen: "xdr" })).toEqual({
      displaySettings: true,
      builtInScreen: "xdr",
    });
    expect(readAppInfo({ v: 1, displaySettings: "yes", builtInScreen: "huge" })).toEqual({
      displaySettings: false,
      builtInScreen: null,
    });
    expect(readAppInfo({ v: 2, displaySettings: true })).toBeNull();
    expect(readAppInfo(undefined)).toBeNull();
  });

  test("reads only the display-settings answer", () => {
    expect(
      readDisplaySettingsAnswer({ action: "display-settings", opened: true }),
    ).toEqual({ opened: true });
    expect(
      readDisplaySettingsAnswer({ action: "display-settings", opened: false }),
    ).toEqual({ opened: false });
    expect(readDisplaySettingsAnswer({ action: "other", opened: true })).toBeNull();
    expect(readDisplaySettingsAnswer({ action: "display-settings" })).toBeNull();
  });

  test("offers the link only inside the app, the steps on a Mac, nothing elsewhere", () => {
    const app = (builtInScreen: "xdr" | "standard" | "none") => ({
      displaySettings: true,
      builtInScreen,
    });
    expect(modeOffer({ app: app("xdr"), mac: true, highDynamicRange: true })).toEqual({
      kind: "app",
      likely: true,
    });
    expect(modeOffer({ app: app("none"), mac: true, highDynamicRange: false })).toEqual({
      kind: "app",
      likely: false,
    });
    expect(
      modeOffer({ app: app("standard"), mac: true, highDynamicRange: true }),
    ).toEqual({ kind: "app", likely: false });
    expect(modeOffer({ app: null, mac: true, highDynamicRange: true })).toEqual({
      kind: "steps",
      likely: true,
    });
    expect(modeOffer({ app: null, mac: true, highDynamicRange: false })).toEqual({
      kind: "steps",
      likely: false,
    });
    expect(modeOffer({ app: null, mac: false, highDynamicRange: true })).toEqual({
      kind: "none",
    });
  });
});
