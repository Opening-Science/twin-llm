import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readToken, toHex } from "./oklch-contrast";

/**
 * docs/design-tokens.json holds the values the website shares with the iPhone,
 * Android and Mac apps. Each app checks its own copy; this checks the website:
 * every colour the file names a web token for renders as that colour in
 * globals.css, in light and dark.
 */

type Pair = { light: string; dark: string; web?: string };

const root = join(import.meta.dir, "../..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");
const shared = JSON.parse(
  readFileSync(join(root, "docs/design-tokens.json"), "utf8"),
) as {
  colour: Record<string, Pair | string>;
  area: Record<string, Pair | string>;
  phone: { space: Record<string, number> };
};

const pairs = (group: Record<string, Pair | string>): [string, Pair][] =>
  Object.entries(group).filter(
    (entry): entry is [string, Pair] => typeof entry[1] !== "string",
  );

const onWeb = [...pairs(shared.colour), ...pairs(shared.area)]
  .filter(([, pair]) => pair.web)
  .map(([name, pair]) => [name, pair.web!, pair] as const);

/** A token the dark theme doesn't set keeps its light value. */
const rendered = (scope: ":root" | ".dark", name: string): string => {
  try {
    return toHex(readToken(css, scope, name));
  } catch (error) {
    if (scope === ".dark") return toHex(readToken(css, ":root", name));
    throw error;
  }
};

describe("shared colours on the website", () => {
  test.each(onWeb)("%s is --%s in globals.css", (_, web, pair) => {
    expect(rendered(":root", web)).toBe(pair.light);
    expect(rendered(".dark", web)).toBe(pair.dark);
  });
});

test("every shared colour is a six-digit lowercase hex", () => {
  for (const [, pair] of [...pairs(shared.colour), ...pairs(shared.area)])
    for (const hex of [pair.light, pair.dark]) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
});

test("all six areas are shared, each with a web token", () => {
  expect(pairs(shared.area).map(([name]) => name)).toEqual([
    "sleep",
    "heart",
    "activity",
    "body",
    "labs",
    "breathing",
  ]);
  for (const [, pair] of pairs(shared.area)) expect(pair.web).toBeDefined();
});

test("the phones' spaces are multiples of 8, with 20 for the margin and card padding", () => {
  const { margin, cardPadding, ...steps } = shared.phone.space;
  expect([margin, cardPadding]).toEqual([20, 20]);
  for (const step of Object.values(steps)) expect(step % 8).toBe(0);
});
