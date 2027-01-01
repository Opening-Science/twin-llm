import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

const css = readFileSync(join(import.meta.dir, "../../../app/globals.css"), "utf8");

/** Every rule whose selector names a recap class, as written. */
const recapRules = css
  .split("\n  }\n")
  .filter((rule) => /\.recap-[a-z-]+/.test(rule.split("{")[0] ?? ""));

describe("Twin Recap follows the brand (docs/brand.md)", () => {
  test("no gradients, no shadows, no colours of its own", () => {
    const body = recapRules.join("\n");
    expect(body).not.toMatch(/gradient\(/);
    expect(body).not.toMatch(/box-shadow|drop-shadow|shadow-/);
    expect(body).not.toMatch(/oklch\(/);
    expect(body).not.toMatch(/#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})\b/i);
  });

  test("the closing card's numbers are in the text colour; the area colour is only a dot", () => {
    const stat = recapRules.find((rule) => rule.includes(".recap-stats dd {"));
    expect(stat).toContain("text-foreground");
    expect(stat).not.toContain("recap-accent");
    expect(css).not.toContain("--recap-stat: var(--recap-accent)");
    const dot =
      css.split(".recap-stats [data-accent] > dt:first-of-type::before {")[1] ?? "";
    expect(dot.slice(0, dot.indexOf("}"))).toContain('content: "";');
    expect(dot.slice(0, dot.indexOf("}"))).toContain("bg-(--recap-accent)");
    // The big number and the guess's answer: text colour too.
    const giant = recapRules.find((rule) => rule.includes(".recap-giant {"));
    expect(giant).toContain("text-foreground");
    expect(giant).not.toContain("recap-accent");
    const answer = recapRules.find((rule) =>
      rule.includes(".recap-guess-option[data-answer] .recap-guess-reveal {"),
    );
    expect(answer).toContain("text-foreground");
  });

  test("each card's one accent is its kit category colour", () => {
    expect(css).toContain(
      '[data-accent="sleep"] {\n    --recap-accent: var(--area-sleep);',
    );
    expect(css).toContain(
      '[data-accent="heart"] {\n    --recap-accent: var(--area-heart);',
    );
    expect(css).toContain(
      '[data-accent="activity"] {\n    --recap-accent: var(--area-activity);',
    );
    expect(css).toContain(
      '[data-accent="vitals"] {\n    --recap-accent: var(--chart-1);',
    );
  });
});
