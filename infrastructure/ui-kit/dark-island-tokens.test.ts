import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Some screens are dark whatever the browser asks for: the kiosk sets
 * `.dark` on its own root, not on <html>. Tailwind's `@theme inline` names
 * (`--color-card: var(--card)`) are declared once at :root, so a hand-written
 * rule that reads `var(--color-card)` gets the light card even inside such a
 * `.dark`, and the kiosk's card went white under pale text in a light-mode
 * browser. Hand-written rules read the theme's own names (`var(--card)`),
 * which resolve where they are used. Utilities are unaffected: `@theme
 * inline` writes the raw name into them.
 */

const css = readFileSync(join(import.meta.dir, "../../app/globals.css"), "utf8");

const outsideThemeBlocks = css.replace(/@theme inline\s*\{[^}]*\}/g, "");

describe("hand-written rules in globals.css", () => {
  test("read theme colours by their own names, not the :root-bound --color-* ones", () => {
    const leaks = outsideThemeBlocks.match(/var\(--color-[a-z-]+\)/g) ?? [];
    expect(leaks).toEqual([]);
  });

  test("the kiosk's card reads the card colour where it is drawn", () => {
    expect(css).toMatch(/\.surface\s*\{\s*background-color:\s*var\(--card\);/);
  });
});
