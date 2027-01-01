import { describe, expect, test } from "bun:test";

import { recapDemoDays } from "./recap-demo";
import { buildRecap } from "./recap-model";
import { ACCENT_TOKEN, maskKicker, posterFor, shareTextOf } from "./recap-poster";

const days = recapDemoDays();
const closing = (period: "1d" | "7d") =>
  buildRecap(days, period).cards.find((card) => card.kind === "share")!;

describe("Hide numbers on saved and shared cards (review, #1022)", () => {
  test("masks the poster's title and tiles; a day with no persona leaks no sleep time", () => {
    const card = closing("1d");
    expect(card.kind === "share" && card.persona).toBeNull();
    const poster = posterFor(card, true, () => "#fff")!;
    for (const text of [poster.title, ...poster.stats.map((s) => s.value)]) {
      expect(text).not.toMatch(/\d/);
    }
  });

  test("masks every line of a plain card's picture; the kicker keeps only its period", () => {
    const text = shareTextOf(
      { kicker: "Twin Recap · last 7 days", big: "5 of 7 nights", line: "1 more" },
      true,
    );
    expect(text.kicker).toBe("Twin Recap · last 7 days");
    expect(`${text.big} ${text.line}`).not.toMatch(/\d/);
  });

  test("the poster's kicker keeps its period, for every period", () => {
    for (const period of ["7d", "10d", "30d", "3m", "6m"] as const) {
      const card = buildRecap(days, period).cards.find((one) => one.kind === "share")!;
      const poster = posterFor(card, true, () => "#fff")!;
      expect(poster.kicker).toBe(posterFor(card, false, () => "#fff")!.kicker);
      expect(poster.kicker).toMatch(/\d/);
    }
  });

  test("a digit in a kicker that is not the period is still hidden", () => {
    expect(maskKicker("Twin Recap · last 30 days · 5 nights")).toBe(
      "Twin Recap · last 30 days · • nights",
    );
    expect(maskKicker("LAST 30 DAYS")).toBe("LAST 30 DAYS");
    expect(maskKicker("12 steps")).toBe("•• steps");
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

test("the saved poster reads each accent's own area colour", () => {
  expect(ACCENT_TOKEN).toEqual({
    sleep: "--area-sleep",
    heart: "--area-heart",
    activity: "--area-activity",
    vitals: "--chart-1",
    none: "--foreground",
  });
});
