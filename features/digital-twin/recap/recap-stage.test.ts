import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { contrast, readToken } from "@/infrastructure/ui-kit/oklch-contrast";

const css = readFileSync(join(import.meta.dir, "../../../app/globals.css"), "utf8");

describe("Twin Recap stages (#1018)", () => {
  const ink = readToken(css, ":root", "recap-ink");
  const soft = readToken(css, ":root", "recap-ink-soft");

  test("white type passes AA on every stage's brightest light and its near-black ground", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const light = readToken(css, ":root", `recap-light-${n}`);
      const ground = readToken(css, ":root", `recap-stage-${n}`);
      expect(contrast(ink, light)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(soft, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("every stage is saturated, not a muddy grey-brown", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expect(readToken(css, ":root", `recap-light-${n}`)[1]).toBeGreaterThanOrEqual(0.12);
    }
  });
});
