import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(import.meta.dir, "recap-cards.tsx"), "utf8");
const twins = source
  .split("<RecapTwin")
  .slice(1)
  .map((rest) => rest.slice(0, rest.indexOf("/>")));

describe("Recap cards: whose body each twin shows", () => {
  test("the closing card, saved and shared as a PNG, never gets the person's scan", () => {
    const closing = twins.filter((props) => props.includes("onCapture"));
    expect(closing).toHaveLength(1);
    expect(closing[0]).not.toContain("bodyUrl");
  });

  test("the opening card's body view does get it", () => {
    const opening = twins.filter((props) => props.includes('sweep="down"'));
    expect(opening).toHaveLength(1);
    expect(opening[0]).toContain("bodyUrl={bodyUrl}");
  });
});
