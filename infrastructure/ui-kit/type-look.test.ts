import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

/**
 * Type keeps the design system's rules (docs/design-system.md, "Type"):
 * 12 px is the smallest text, and there is no Semibold, because Selecta has
 * none and the browser would guess one. The kiosk keeps its own scale.
 */

const root = join(import.meta.dir, "..", "..");
const sources = [
  ...new Glob("{app,features,infrastructure}/**/*.{ts,tsx,css}").scanSync(root),
].filter(
  (path) =>
    !path.includes(".test.") && !path.includes("/kiosk/") && path !== "app/globals.css",
);
const css = readFileSync(join(root, "app/globals.css"), "utf8");

/** Every text size set by hand, as a class or a rule, in pixels (a rem is 16 px). */
const handSizes = (text: string): number[] =>
  [
    ...text.matchAll(
      /text-\[(\d+(?:\.\d+)?)(px|rem)\]|font-size:\s*(\d+(?:\.\d+)?)(px|rem)/g,
    ),
  ].map(([, a, unitA, b, unitB]) => {
    const value = Number(a ?? b);
    return (unitA ?? unitB) === "rem" ? value * 16 : value;
  });
const tooSmall = (text: string): number[] => handSizes(text).filter((px) => px < 12);

describe("12 px is the smallest text", () => {
  test("the check reads sizes", () => {
    expect(
      tooSmall("text-[11px] text-[0.75rem] text-[0.6875rem] font-size: 10px"),
    ).toEqual([11, 11, 10]);
  });

  test("no component sets text under 12 px", () => {
    const small = sources.filter(
      (path) => tooSmall(readFileSync(join(root, path), "utf8")).length > 0,
    );
    expect(small).toEqual([]);
  });

  test("no rule in globals.css sets text under 12 px", () => {
    expect(tooSmall(css)).toEqual([]);
  });
});

describe("no Semibold", () => {
  test("no component asks for Semibold", () => {
    const semibold = sources.filter((path) =>
      readFileSync(join(root, path), "utf8").includes("font-semibold"),
    );
    expect(semibold).toEqual([]);
  });

  test("globals.css asks for Semibold only in the kiosk's own rules", () => {
    expect(css).not.toContain("font-semibold");
    const rules = [...css.matchAll(/([^{}]+)\{[^{}]*font-weight:\s*600/g)];
    expect(
      rules.map(([, selector]) => selector?.trim()).filter((s) => !s?.includes(".kiosk")),
    ).toEqual([]);
  });
});
