import { describe, expect, test } from "bun:test";

import { recapDemoDays } from "./recap-demo";
import { buildRecap } from "./recap-model";
import { posterFor, shareTextOf } from "./recap-poster";

const days = recapDemoDays();
const closing = (period: "1d" | "7d") =>
  buildRecap(days, period).cards.find((card) => card.kind === "share")!;

describe("Hide numbers on saved and shared cards (review, #1022)", () => {
  test("masks the poster's title, kicker and tiles; a day with no persona leaks no sleep time", () => {
    const card = closing("1d");
    expect(card.kind === "share" && card.persona).toBeNull();
    const poster = posterFor(card, true, () => "#fff")!;
    for (const text of [
      poster.kicker,
      poster.title,
      ...poster.stats.map((s) => s.value),
    ]) {
      expect(text).not.toMatch(/\d/);
    }
  });

  test("masks every line of a plain card's picture, kicker included", () => {
    const text = shareTextOf(
      { kicker: "Twin Recap · last 7 days", big: "5 of 7 nights", line: "1 more" },
      true,
    );
    expect(`${text.kicker} ${text.big} ${text.line}`).not.toMatch(/\d/);
  });

  test("shown numbers stay as they are", () => {
    const poster = posterFor(closing("7d"), false, () => "#fff")!;
    expect(poster.title).toBe("Steady sleeper");
    expect(poster.stats.map((s) => s.value)).toContain("5/7");
  });

  test("only the closing card is a poster", () => {
    const sleep = buildRecap(days, "7d").cards.find((card) => card.kind === "sleep")!;
    expect(posterFor(sleep, false, () => "#fff")).toBeNull();
  });
});
