import {
  DEFAULT_EFFORT,
  EFFORT_COPY,
  type EffortLevel,
} from "@/infrastructure/chat-effort";

import type { ChatMode } from "./chat-modes";
import {
  DEFAULT_UNCHECKED_ANSWERS,
  UNCHECKED_ANSWERS_COPY,
  UNCHECKED_ANSWERS_TITLE,
  type UncheckedAnswers,
} from "./unchecked-answers";

/**
 * The prompt bar's settings on a phone (docs/phone-view.md). Below lg the bar
 * is one row, and its controls sit behind + in one sheet. A setting that
 * changes what an answer may contain must not vanish there, so each one that
 * differs from its default shows as a quiet chip above the bar. At the
 * defaults (Auto, Balanced, answers with no lookup withheld) there are none.
 * The settings and their defaults are the desktop's: only where they show
 * changes.
 */

export type AskSetting = "mode" | "effort" | "unchecked";

export type AskChip = Readonly<{ setting: AskSetting; label: string }>;

export const ASK_SHEET_TITLE = "Ask with";

/** What the sheet's rows are called, in the order they stand. */
export const ASK_ROW_LABELS = {
  sources: "Sources",
  commands: "Commands",
  images: "Images",
  mode: "Model",
  effort: "Effort",
  unchecked: UNCHECKED_ANSWERS_TITLE,
  wearables: "Linked wearables",
} as const;

/**
 * The Commands row: on a phone the short placeholder no longer says "/ for
 * commands", so the sheet offers them. The list opens only for a box that
 * holds nothing but the command, so with words typed the row says so
 * instead of replacing them.
 */
export const commandsRow = (
  draft: string,
): Readonly<{ label: string; enabled: boolean }> =>
  draft.trim() === ""
    ? { label: "/ Pick a command", enabled: true }
    : { label: "Clear the box to pick a command", enabled: false };

export const ASK_SHEET_LINE =
  "A setting that differs from its default shows above the box.";

/** The phone bar's short placeholder; the desktop keeps its longer one. */
export const phonePlaceholder = (incognito: boolean): string =>
  incognito ? "Ask in incognito" : "Ask TwinLLM";

export const ASK_MORE_LABEL = "More ask settings";

/** The chips' button: what it says to a screen reader. */
export const chipsLabel = (labels: readonly string[]): string =>
  `Changed settings: ${labels.join(", ")}. Open the ask settings`;

/** A linked wearable's chip: its data can go into an answer, so it shows too. */
export const linkedChip = (name: string): string => `${name} linked`;

/**
 * The chips for the settings that differ from their defaults, in the sheet's
 * order. `modeSummary` is the desktop pill's own words for the mode and its
 * models, so the chip names the same thing the desktop shows.
 */
export const askChips = ({
  mode,
  modeSummary,
  effort,
  unchecked,
}: Readonly<{
  mode: ChatMode;
  modeSummary: string;
  effort: EffortLevel;
  unchecked: UncheckedAnswers;
}>): readonly AskChip[] => [
  ...(mode === "auto" ? [] : [{ setting: "mode" as const, label: modeSummary }]),
  ...(effort === DEFAULT_EFFORT
    ? []
    : [{ setting: "effort" as const, label: `${EFFORT_COPY[effort].label} effort` }]),
  ...(unchecked === DEFAULT_UNCHECKED_ANSWERS
    ? []
    : [
        {
          setting: "unchecked" as const,
          label: `No lookup: ${UNCHECKED_ANSWERS_COPY[unchecked].label.toLowerCase()}`,
        },
      ]),
];
