import {
  DEFAULT_EFFORT,
  EFFORT_COPY,
  type EffortLevel,
} from "@/infrastructure/chat-effort";

import type { ChatMode } from "./chat-modes";
import { UNCHECKED_ANSWERS_TITLE } from "./unchecked-answers";

/**
 * The prompt bar's settings (docs/phone-view.md). On every screen the bar is
 * one row, and its controls sit behind + in one menu. A mode or
 * an effort that differs from its default (Auto, Balanced) shows as a quiet
 * chip above the bar. The choice for answers without a source shows in the menu
 * only: an answer it lets through carries its own note, on screen and in the
 * export.
 */

/** The settings in the menu, each a face of its own (ask-menu.tsx). */
export type AskSetting = "mode" | "effort" | "unchecked";

export type AskChip = Readonly<{
  setting: Exclude<AskSetting, "unchecked">;
  label: string;
}>;

export const ASK_SHEET_TITLE = "Ask with";

/** What the menu's rows are called, in the order they stand. */
export const ASK_ROW_LABELS = {
  sources: "Add a source",
  commands: "Pick a command",
  images: "Add an image",
  mode: "Model",
  effort: "Effort",
  unchecked: UNCHECKED_ANSWERS_TITLE,
  wearables: "Linked wearables",
} as const;

/**
 * The Commands row: the short placeholder does not say "/ for commands", so
 * the menu offers them. The list opens only for a box that
 * holds nothing but the command, so with words typed the row says so
 * instead of replacing them.
 */
export const commandsRow = (
  draft: string,
): Readonly<{ label: string; enabled: boolean }> =>
  draft.trim() === ""
    ? { label: ASK_ROW_LABELS.commands, enabled: true }
    : { label: "Clear the box to pick a command", enabled: false };

/** The menu's close button. */
export const ASK_MENU_CLOSE = "Close the ask settings";

/** The bar's placeholder. */
export const askPlaceholder = (incognito: boolean): string =>
  incognito ? "Ask in incognito" : "Ask TwinLLM";

export const ASK_MORE_LABEL = "More ask settings";

/** The chips' button: what it says to a screen reader. */
export const chipsLabel = (labels: readonly string[]): string =>
  `Changed settings: ${labels.join(", ")}. Open the ask settings`;

/** A linked wearable's chip: its data can go into an answer, so it shows too. */
export const linkedChip = (name: string): string => `${name} linked`;

/**
 * The chips for the settings that differ from their defaults, in the menu's
 * order. `modeSummary` is the mode picker's own words for the mode and its
 * models, so the chip names the same thing the menu shows.
 */
export const askChips = ({
  mode,
  modeSummary,
  effort,
}: Readonly<{
  mode: ChatMode;
  modeSummary: string;
  effort: EffortLevel;
}>): readonly AskChip[] => [
  ...(mode === "auto" ? [] : [{ setting: "mode" as const, label: modeSummary }]),
  ...(effort === DEFAULT_EFFORT
    ? []
    : [{ setting: "effort" as const, label: `${EFFORT_COPY[effort].label} effort` }]),
];
