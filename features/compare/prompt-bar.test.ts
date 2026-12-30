import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

/** The one-row prompt bar (docs/phone-view.md), read from its source: it needs a browser to render. */

const bar = readFileSync(join(import.meta.dir, "prompt-bar.tsx"), "utf8");
const count = (part: string): number => bar.split(part).length - 1;

describe("the prompt bar's one row", () => {
  test("nothing in it is drawn for one screen size only", () => {
    expect(bar).not.toContain("lg:hidden");
    expect(bar).not.toContain("lg:flex");
  });

  test("the sheet and the dropdown draw the same menu", () => {
    expect(count("{askMenu}")).toBe(1);
    expect(count("{askMenu(null)}")).toBe(1);
  });

  test("only one of the two opens: the dropdown from lg, the sheet below it", () => {
    expect(count("<Popover open={sheetOpen && !phone}")).toBe(1);
    expect(bar).toMatch(/<BottomSheet\s+open=\{sheetOpen && phone\}/);
  });

  test("the bar's padding comes from .prompt-form alone, so its round ends fit", () => {
    const form = /className="(prompt-form [^"]*)"/.exec(bar)?.[1] ?? "";
    expect(form).not.toBe("");
    expect(form).not.toMatch(/(^| )(p|px|py|gap)-/);
  });

  test("each setting is offered once, in the menu", () => {
    for (const picker of ["<ModePicker", "<EffortPicker", "<UncheckedAnswersPicker"])
      expect(count(picker)).toBe(1);
  });

  test("changed settings show above the bar on every screen", () => {
    expect(count('className="ask-chips"')).toBe(1);
  });
});
