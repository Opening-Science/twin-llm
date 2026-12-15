import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Your Twin, Your Day and Twin Recap on a desktop, a tablet, a phone and the
 * booth panel (#1054). These read the real globals.css: touch screens get
 * 44 px controls, the booth doubles the shell's type, and Twin Recap fills a
 * tall portrait screen instead of overflowing it.
 */

const css = readFileSync(join(import.meta.dir, "../../app/globals.css"), "utf8");

const section = css.slice(css.indexOf("--- Screen sizes (#1054)"));

/** The body of the first block whose prelude is exactly `prelude`. */
const block = (source: string, prelude: string): string => {
  const start = source.indexOf(`${prelude} {`);
  if (start === -1) return "";
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let at = open; at < source.length; at += 1) {
    if (source[at] === "{") depth += 1;
    if (source[at] === "}") depth -= 1;
    if (depth === 0) return source.slice(open + 1, at);
  }
  return "";
};

describe("touch targets", () => {
  const touch = block(section, "@media (pointer: coarse)");

  test("sit in the base layer at zero specificity", () => {
    expect(block(section, "@layer base")).toContain("@media (pointer: coarse)");
    expect(touch).toContain(":where(");
  });

  test("are at least 44 px high for every kind of control", () => {
    for (const control of [
      "button",
      "select",
      "summary",
      'input[type="range"]',
      '[role="button"]',
      '[role="tab"]',
      '[role="switch"]',
      'label:has(> input[type="checkbox"])',
    ]) {
      expect(touch).toContain(control);
    }
    expect(touch).toContain("min-height: 2.75rem;");
    expect(touch).toContain("min-width: 2.75rem;");
  });

  test("leave room for Your Day's taller replay in both stage heights", () => {
    expect(section).toContain("--twin-touch-reserve: 3rem;");
    expect(css.match(/var\(--twin-touch-reserve, 0rem\)/g)).toHaveLength(2);
  });
});

describe("the booth panel", () => {
  test("doubles the shell's root size on a 4K portrait screen, never the kiosk's", () => {
    const booth = block(
      section,
      "@media (orientation: portrait) and (min-width: 1800px)",
    );
    expect(booth).toContain("html:has(.shell-frame)");
    expect(booth).toContain("font-size: 200%;");
  });

  test("shows Twin Recap full screen on a portrait screen as wide as a laptop", () => {
    const recap = block(section, "@media (min-width: 64rem) and (orientation: portrait)");
    expect(block(recap, ".recap-root .recap-side")).toContain("display: none;");
    expect(block(recap, ".recap-root .recap-column")).toContain("width: 100%;");
    expect(block(recap, ".recap-root .recap-column")).toContain("height: 100dvh;");
  });
});

describe("type on the twin pages", () => {
  test("is sized in rem, so it follows the booth's root size", () => {
    for (const file of [
      "features/digital-twin/digital-twin-screen.tsx",
      "features/digital-twin/bodyloop-avatar.tsx",
      "features/digital-twin/anatomy/anatomy-controls.tsx",
      "features/digital-twin/biomarkers/biomarker-detail.tsx",
      "features/digital-twin/environment/pick-card.tsx",
      "infrastructure/charts/kit/c07-streak-grid.tsx",
    ]) {
      const source = readFileSync(join(import.meta.dir, "../..", file), "utf8");
      expect({ file, px: source.match(/text-\[\d+(\.\d+)?px\]/g) }).toEqual({
        file,
        px: null,
      });
    }
    expect(css.match(/text-\[\d+(\.\d+)?px\]/g)).toBeNull();
  });
});
