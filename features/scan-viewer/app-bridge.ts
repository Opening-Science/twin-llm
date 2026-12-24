/**
 * What the Mac app tells the scan page, and how the page asks it to open
 * Display settings (twin-llm-mac docs/page-bridge.md).
 *
 * - On its own local site, in the main frame, the app defines
 *   `window.twinLLMApp = { v: 1, displaySettings, builtInScreen }` before any
 *   script runs. In a browser it is undefined.
 * - The page links, in the same window, to the fixed address
 *   `twinllm-app:display-settings`. The scheme is not registered with macOS, so
 *   only the app's own web view acts on it, and only for a clicked link.
 * - Afterwards the app dispatches a `twinllm-app` event with
 *   `{ action: "display-settings", opened }`. `opened` only means System
 *   Settings opened; it never says which preset is chosen.
 *
 * `builtInScreen` is a hint from public facts (an XDR built-in screen, a plain
 * one, or none), never a reading of the presets: macOS has no public way to
 * read or switch them.
 */

export const DISPLAY_SETTINGS_HREF = "twinllm-app:display-settings";
export const APP_EVENT = "twinllm-app";

export type BuiltInScreen = "xdr" | "standard" | "none";

export type AppInfo = Readonly<{
  displaySettings: boolean;
  builtInScreen: BuiltInScreen | null;
}>;

const SCREENS: readonly BuiltInScreen[] = ["xdr", "standard", "none"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The app's note, or null in a browser or for anything not shaped like version 1. */
export const readAppInfo = (value: unknown): AppInfo | null => {
  if (!isRecord(value) || value.v !== 1) return null;
  const screen = SCREENS.find((s) => s === value.builtInScreen) ?? null;
  return { displaySettings: value.displaySettings === true, builtInScreen: screen };
};

/** The answer to the link, or null for any other event of the app's. */
export const readDisplaySettingsAnswer = (
  detail: unknown,
): { opened: boolean } | null => {
  if (!isRecord(detail) || detail.action !== "display-settings") return null;
  return typeof detail.opened === "boolean" ? { opened: detail.opened } : null;
};

export type ModeOffer =
  /** Inside the app: the link, then the steps. */
  | Readonly<{ kind: "app"; likely: boolean }>
  /** A Mac browser: the written steps only. */
  | Readonly<{ kind: "steps"; likely: boolean }>
  /** Not a Mac: nothing is offered. */
  | Readonly<{ kind: "none" }>;

export type ScreenFacts = Readonly<{
  app: AppInfo | null;
  /** navigator.platform or userAgentData says macOS. */
  mac: boolean;
  /** CSS `(dynamic-range: high)` matches. */
  highDynamicRange: boolean;
}>;

/**
 * Where to offer the mode. "likely" picks the firmer wording: the app saw an
 * XDR built-in screen, or a Mac browser reports a high-dynamic-range screen.
 */
export const modeOffer = ({ app, mac, highDynamicRange }: ScreenFacts): ModeOffer => {
  if (app?.displaySettings) return { kind: "app", likely: app.builtInScreen === "xdr" };
  if (app !== null || mac) {
    return { kind: "steps", likely: app?.builtInScreen === "xdr" || highDynamicRange };
  }
  return { kind: "none" };
};

/** Read in the browser only. */
export const browserScreenFacts = (): ScreenFacts => {
  const w = window as unknown as { twinLLMApp?: unknown };
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? navigator.platform ?? "";
  const touch = navigator.maxTouchPoints > 1;
  return {
    app: readAppInfo(w.twinLLMApp),
    // An iPad reports "MacIntel" too; it has touch points, a Mac does not.
    mac: /mac/i.test(platform) && !touch,
    highDynamicRange: window.matchMedia?.("(dynamic-range: high)").matches ?? false,
  };
};
