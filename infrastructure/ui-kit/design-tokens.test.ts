import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { BELOW_DESKTOP, BELOW_TABLET, DESKTOP_UP } from "./screens";

/**
 * The design system's token layer (docs/design-system.md). These read the real
 * globals.css: every space is on the 4 px grid, no text is under 12 px, layers
 * keep their order, and each window width is written one way.
 */

const css = readFileSync(join(import.meta.dir, "../../app/globals.css"), "utf8");

const start = css.indexOf("--- Design system tokens");
const end = css.indexOf("--- end Design system tokens");
const section = css.slice(start, end);

/** The value of `--name` in the token section, or undefined. */
const token = (name: string): string | undefined =>
  new RegExp(`\\s--${name}:\\s*([^;]+);`).exec(section)?.[1]?.trim();

const px = (value: string | undefined): number => {
  const match = /^(-?[\d.]+)rem$/.exec(value ?? "");
  if (!match) throw new Error(`not a rem value: ${value}`);
  return Number(match[1]) * 16;
};

describe("the token section", () => {
  test("exists once, after the page widths", () => {
    expect(start).toBeGreaterThan(css.indexOf("--- end Page widths and spacing"));
    expect(end).toBeGreaterThan(start);
    expect(css.indexOf("--- Design system tokens", start + 1)).toBe(-1);
  });
});

describe("spacing", () => {
  const roles = {
    "space-inline": 8,
    "space-row": 12,
    "card-pad-narrow": 12,
    "card-pad": 16,
    "card-pad-wide": 20,
    "panel-pad": 16,
    "card-gap": 12,
    "card-gap-grid": 16,
  } as const;

  test("each role has its step from the scale", () => {
    for (const [name, expected] of Object.entries(roles)) {
      expect(px(token(name))).toBe(expected);
    }
  });

  test("every step is on the 4 px grid", () => {
    for (const name of Object.keys(roles)) {
      expect(px(token(name)) % 4).toBe(0);
    }
  });

  test("the roles are classes too", () => {
    for (const [utility, role] of [
      ["inline", "space-inline"],
      ["row", "space-row"],
      ["card", "card-pad"],
      ["card-narrow", "card-pad-narrow"],
      ["card-wide", "card-pad-wide"],
      ["panel", "panel-pad"],
    ] as const) {
      expect(token(`spacing-${utility}`)).toBe(`var(--${role})`);
    }
  });
});

describe("type", () => {
  const roles = {
    caption: [12, 16],
    interface: [14, 20],
    body: [16, 24],
    title: [16, 24],
    section: [20, 26],
    figure: [24, 32],
  } as const;

  test("each role has its size and line height", () => {
    for (const [name, [size, line]] of Object.entries(roles)) {
      expect(px(token(`text-${name}`))).toBe(size);
      expect(px(token(`text-${name}--line-height`))).toBe(line);
    }
  });

  test("no role is under 12 px", () => {
    for (const name of Object.keys(roles)) {
      expect(px(token(`text-${name}`))).toBeGreaterThanOrEqual(12);
    }
  });

  test("a title is Medium, the one weight besides Regular for words", () => {
    // Built from parts, so Tailwind's class scan does not read it as a class name.
    expect(token(["text-title", "font-weight"].join("--"))).toBe("500");
  });

  // A theme key named like an existing component class would make a utility of
  // the same name that overrides it, a visible change.
  test("never redefine the existing .text-display or .text-readout", () => {
    expect(css).not.toMatch(/--text-display:/);
    expect(css).not.toMatch(/--text-readout:/);
  });
});

describe("layers and the float shadow", () => {
  test("layers keep their order, lowest first", () => {
    const order = ["raised", "header", "sidebar", "overlay", "popover"].map((name) =>
      Number(token(`layer-${name}`)),
    );
    expect(order).toEqual([10, 20, 30, 40, 50]);
  });

  test("one float shadow, in both themes, offered as shadow-float", () => {
    expect(token("shadow-float")).toBe("var(--float-shadow)");
    expect(section.match(/--float-shadow:/g)).toHaveLength(2);
    expect(section).toContain(".dark {");
  });
});

describe("window widths", () => {
  test("the shared queries are Tailwind's md and lg, in the range form", () => {
    expect(BELOW_TABLET).toBe("(width < 48rem)");
    expect(BELOW_DESKTOP).toBe("(width < 64rem)");
    expect(DESKTOP_UP).toBe("(width >= 64rem)");
  });

  test("globals.css no longer writes the same widths in other forms", () => {
    const queries = css.match(/@media[^{]+/g) ?? [];
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      expect(query).not.toMatch(/(max|min)-width:\s*(639px|640px|63\.999rem|47\.99rem)/);
    }
  });
});
