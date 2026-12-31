import { describe, expect, test } from "bun:test";

import { DEFAULT_EFFORT, EFFORT_LEVELS } from "@/infrastructure/chat-effort";

import {
  ASK_ROW_LABELS,
  askChips,
  chipsLabel,
  commandsRow,
  linkedChip,
  askPlaceholder,
} from "./ask-settings";
import { slashQuery } from "./prompt-menus";
import { UNCHECKED_NOTE } from "./unchecked-answers";

const defaults = {
  mode: "auto",
  modeSummary: "Auto",
  effort: "balanced",
} as const;

describe("the changed-setting chips", () => {
  test("the defaults are Auto and Balanced, and show no chip", () => {
    expect(DEFAULT_EFFORT).toBe("balanced");
    expect(askChips(defaults)).toEqual([]);
  });

  test("the choice for answers without a source is in the menu; the answer carries the note", () => {
    expect(ASK_ROW_LABELS.unchecked).toBe("Answers without a source");
    expect(UNCHECKED_NOTE).toContain("Not checked against your records");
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

  test("several changes keep the menu's order: model, effort", () => {
    const chips = askChips({
      mode: "compare",
      modeSummary: "Compare · 2",
      effort: "quick",
    });
    expect(chips.map((chip) => chip.setting)).toEqual(["mode", "effort"]);
    expect(chipsLabel(chips.map((chip) => chip.label))).toBe(
      "Changed settings: Compare · 2, Quick effort. Open the ask settings",
    );
  });

  test("a linked wearable shows as a chip too", () => {
    expect(linkedChip("Oura")).toBe("Oura linked");
  });

  test("the phone placeholder is short", () => {
    expect(askPlaceholder(false)).toBe("Ask TwinLLM");
    expect(askPlaceholder(true)).toBe("Ask in incognito");
  });
});

describe("commands can be found from the phone's sheet", () => {
  test("the sheet has a Commands row, just after Sources", () => {
    const rows = Object.keys(ASK_ROW_LABELS);
    expect(ASK_ROW_LABELS.commands).toBe("Pick a command");
    expect(rows.indexOf("commands")).toBe(rows.indexOf("sources") + 1);
  });

  test("with an empty box it types the / that opens the list", () => {
    expect(commandsRow("")).toEqual({ label: "Pick a command", enabled: true });
    expect(commandsRow("  ")).toEqual({ label: "Pick a command", enabled: true });
    expect(slashQuery("/")).toBe("");
  });

  test("with words typed it says why, and replaces nothing", () => {
    expect(commandsRow("How did I sleep")).toEqual({
      label: "Clear the box to pick a command",
      enabled: false,
    });
  });
});
