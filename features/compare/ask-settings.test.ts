import { describe, expect, test } from "bun:test";

import { DEFAULT_EFFORT, EFFORT_LEVELS } from "@/infrastructure/chat-effort";

import {
  ASK_ROW_LABELS,
  askChips,
  chipsLabel,
  commandsRow,
  linkedChip,
  phonePlaceholder,
} from "./ask-settings";
import { slashQuery } from "./prompt-menus";
import { DEFAULT_UNCHECKED_ANSWERS, UNCHECKED_ANSWERS_COPY } from "./unchecked-answers";

const defaults = {
  mode: "auto",
  modeSummary: "Auto",
  effort: "balanced",
  unchecked: "withhold",
} as const;

describe("the phone bar's changed-setting chips", () => {
  test("the defaults are Auto, Balanced and withhold, and show no chip", () => {
    expect(DEFAULT_EFFORT).toBe("balanced");
    expect(DEFAULT_UNCHECKED_ANSWERS).toBe("withhold");
    expect(askChips(defaults)).toEqual([]);
  });

  test("answers with no lookup shown gives a chip in the setting's own words", () => {
    expect(askChips({ ...defaults, unchecked: "show" })).toEqual([
      { setting: "unchecked", label: "No lookup: show with a warning" },
    ]);
    // The words come from the setting's copy, which says what it does.
    expect(UNCHECKED_ANSWERS_COPY.show.label).toBe("Show with a warning");
    expect(UNCHECKED_ANSWERS_COPY.show.line).toContain("shown with a note");
  });

  test("every effort but Balanced gives a chip", () => {
    for (const effort of EFFORT_LEVELS) {
      const chips = askChips({ ...defaults, effort });
      expect(chips.length).toBe(effort === "balanced" ? 0 : 1);
    }
    expect(askChips({ ...defaults, effort: "deep" })).toEqual([
      { setting: "effort", label: "Deep effort" },
    ]);
  });

  test("any mode but Auto gives a chip with the desktop pill's words", () => {
    for (const mode of ["basic", "specialists", "compare"] as const) {
      expect(askChips({ ...defaults, mode, modeSummary: `${mode} words` })).toEqual([
        { setting: "mode", label: `${mode} words` },
      ]);
    }
  });

  test("several changes keep the sheet's order: model, effort, lookup", () => {
    const chips = askChips({
      mode: "compare",
      modeSummary: "Compare · 2",
      effort: "quick",
      unchecked: "show",
    });
    expect(chips.map((chip) => chip.setting)).toEqual(["mode", "effort", "unchecked"]);
    expect(chipsLabel(chips.map((chip) => chip.label))).toBe(
      "Changed settings: Compare · 2, Quick effort, No lookup: show with a warning. Open the ask settings",
    );
  });

  test("a linked wearable shows as a chip too", () => {
    expect(linkedChip("Oura")).toBe("Oura linked");
  });

  test("the phone placeholder is short", () => {
    expect(phonePlaceholder(false)).toBe("Ask TwinLLM");
    expect(phonePlaceholder(true)).toBe("Ask in incognito");
  });
});

describe("commands can be found from the phone's sheet", () => {
  test("the sheet has a Commands row, just after Sources", () => {
    const rows = Object.keys(ASK_ROW_LABELS);
    expect(ASK_ROW_LABELS.commands).toBe("Commands");
    expect(rows.indexOf("commands")).toBe(rows.indexOf("sources") + 1);
  });

  test("with an empty box it types the / that opens the list", () => {
    expect(commandsRow("")).toEqual({ label: "/ Pick a command", enabled: true });
    expect(commandsRow("  ")).toEqual({ label: "/ Pick a command", enabled: true });
    expect(slashQuery("/")).toBe("");
  });

  test("with words typed it says why, and replaces nothing", () => {
    expect(commandsRow("How did I sleep")).toEqual({
      label: "Clear the box to pick a command",
      enabled: false,
    });
  });
});
