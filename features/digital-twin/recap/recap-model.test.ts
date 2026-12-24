import { describe, expect, test } from "bun:test";

import {
  recapDemoDays,
  RECAP_DEMO_LAST_DAY,
  RECAP_DEMO_LENGTH,
  type RecapDay,
} from "./recap-demo";
import { buildRecap, parsePeriod, RECAP_PERIODS } from "./recap-model";

const days = recapDemoDays();
const present = (values: readonly (number | null)[]): number[] =>
  values.filter((value): value is number => value !== null);
const ids = (
  period: (typeof RECAP_PERIODS)[number],
  history: readonly RecapDay[] = days,
) => buildRecap(history, period).cards.map((card) => card.id);

describe("recapDemoDays", () => {
  test("six months, oldest first, ending on the demo's last day, the same every call", () => {
    expect(days).toHaveLength(RECAP_DEMO_LENGTH);
    expect(days.at(-1)?.date).toBe(RECAP_DEMO_LAST_DAY);
    expect(days.map((d) => d.date)).toEqual([...days.map((d) => d.date)].sort());
    expect(new Set(days.map((d) => d.date)).size).toBe(RECAP_DEMO_LENGTH);
    expect(recapDemoDays()).toEqual(days);
  });
});

describe("parsePeriod", () => {
  test("a known period is kept; anything else is the last 7 days", () => {
    expect(parsePeriod("3m")).toBe("3m");
    expect(parsePeriod(["30d", "1d"])).toBe("30d");
    expect(parsePeriod("2y")).toBe("7d");
    expect(parsePeriod(undefined)).toBe("7d");
  });
});

describe("buildRecap", () => {
  test("the story grows with the period: six cards for a day, eleven for a week, thirteen for six months", () => {
    expect(ids("1d")).toEqual([
      "intro",
      "headline",
      "sleep",
      "heart",
      "activity",
      "share",
    ]);
    expect(ids("7d")).toEqual([
      "intro",
      "headline",
      "guess",
      "sleep",
      "heart",
      "activity",
      "trail",
      "pace",
      "rhythm",
      "steps",
      "share",
    ]);
    expect(ids("6m")).toEqual([
      "intro",
      "headline",
      "guess",
      "sleep",
      "heart",
      "activity",
      "trail",
      "pace",
      "rhythm",
      "movers",
      "receipts",
      "steps",
      "share",
    ]);
  });

  test("thirty days and longer add the month-by-month receipts", () => {
    for (const period of ["30d", "3m", "6m"] as const) {
      expect(ids(period)).toContain("receipts");
    }
    const receipts = buildRecap(days, "6m").cards.find(
      (card) => card.kind === "receipts",
    );
    expect(
      receipts?.kind === "receipts" && receipts.receipts[0]?.bars.values.length,
    ).toBe(6);
  });

  test("one day has no rhythm: too few nights to say", () => {
    expect(ids("1d")).not.toContain("rhythm");
    const headline = buildRecap(days, "1d").cards[1];
    expect(headline?.share.line).toBe("You slept this long last night.");
  });

  test("with steps, the activity card counts steps and names its active minutes", () => {
    const card = buildRecap(days, "7d").cards.find((one) => one.kind === "activity");
    expect(card?.kind === "activity" && [card.heroUnit, card.caption]).toEqual([
      "steps",
      "Steps a day",
    ]);
    expect(card?.receipt?.rows.map((row) => row.label)).toEqual([
      "Steps a day",
      "Active minutes a day",
    ]);
  });

  test("with no steps, the activity card stands on active minutes", () => {
    const noSteps = days.map((day) => ({ ...day, steps: null }));
    const recap = buildRecap(noSteps, "7d");
    const card = recap.cards.find((one) => one.kind === "activity");
    const minutes = present(noSteps.slice(-7).map((day) => day.activeMinutes));
    const hero = String(Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length));
    expect(card?.kind === "activity" && card).toMatchObject({
      hero,
      heroUnit: "min",
      caption: "Active minutes a day",
      sentence: "Your daily average of active minutes, from your workouts.",
      share: { big: `${hero} min` },
    });
    expect(card?.receipt?.rows).toEqual([
      { label: "Active minutes a day", value: `${hero} min` },
    ]);
  });

  test("cards with no data drop out", () => {
    const blank = days.map((day) => ({
      ...day,
      walkKm: null,
      steps: null,
      activeMinutes: null,
    }));
    expect(ids("7d", blank)).not.toContain("trail");
    expect(ids("7d", blank)).not.toContain("activity");
    const nothing = days.map((day) =>
      Object.fromEntries(
        Object.entries(day).map(([k, v]) => [k, k === "date" ? v : null]),
      ),
    ) as unknown as RecapDay[];
    expect(ids("7d", nothing)).toEqual(["intro", "steps", "share"]);
    expect(ids("1d", nothing)).toEqual(["intro", "share"]);
  });

  test("the headline counts nights over seven hours", () => {
    const week = days.slice(-7);
    const over = week.filter((d) => (d.sleepMinutes ?? 0) >= 420).length;
    const asleep = week.filter((d) => d.sleepMinutes !== null).length;
    expect(buildRecap(days, "7d").cards[1]?.share.big).toBe(
      `${over} of ${asleep} nights over 7 h`,
    );
  });

  test("at most three movers, and two or three steps to try", () => {
    for (const period of RECAP_PERIODS) {
      const recap = buildRecap(days, period);
      const movers = recap.cards.find((card) => card.kind === "movers");
      if (movers?.kind === "movers") expect(movers.movers.length).toBeLessThanOrEqual(3);
      const steps = recap.cards.find((card) => card.kind === "steps");
      if (steps?.kind === "steps") expect(steps.steps.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("each card takes its kit category's colour, the same in every period", () => {
    const accent = (period: (typeof RECAP_PERIODS)[number], id: string) =>
      buildRecap(days, period).cards.find((card) => card.id === id)?.accent;
    expect(accent("7d", "sleep")).toBe("sleep");
    expect(accent("6m", "sleep")).toBe("sleep");
    expect(accent("7d", "heart")).toBe("heart");
    expect(accent("7d", "activity")).toBe("activity");
  });
});

describe("receipts, comparisons and privacy (spec)", () => {
  test("every domain card carries a receipt with its source and coverage", () => {
    for (const card of buildRecap(days, "30d").cards) {
      if (
        ["sleep", "heart", "activity", "trail", "rhythm", "headline"].includes(card.kind)
      ) {
        expect(card.receipt?.source).toContain("Synthetic");
        expect(card.receipt?.coverage).toMatch(
          /of 30 (nights|days)|walks? with location/,
        );
      }
    }
  });

  test("a day with nothing synced stays a gap in the breakdown, never filled", () => {
    // Day 175 of 183 is off its charger: inside the last ten days.
    const tenDays = buildRecap(days, "10d").cards.find((card) => card.kind === "sleep");
    expect(tenDays?.receipt?.by).toBe("By day");
    expect(tenDays?.receipt?.breakdown.some((row) => row.value === null)).toBe(true);
    expect(tenDays?.receipt?.coverage).toBe("9 of 10 nights");
  });

  test("the big number compares with the person's own previous days only", () => {
    const headline = buildRecap(days, "7d").cards.find(
      (card) => card.kind === "headline",
    );
    expect(headline?.kind === "headline" && headline.comparison).toMatch(
      /your previous 7 days\.$/,
    );
    const day = buildRecap(days, "1d").cards.find((card) => card.kind === "headline");
    expect(day?.kind === "headline" && day.comparison).toMatch(/your 7-day average\.$/);
  });

  test("the guess offers three nights and knows the longest", () => {
    const guess = buildRecap(days, "7d").cards.find((card) => card.kind === "guess");
    if (guess?.kind !== "guess") throw new Error("no guess card");
    expect(guess.options).toHaveLength(3);
    const longest = Math.max(
      ...days.slice(-7).flatMap((d) => (d.sleepMinutes === null ? [] : [d.sleepMinutes])),
    );
    expect(guess.answer).toBeGreaterThanOrEqual(0);
    expect(guess.share.line).toContain("longest night");
    expect(longest).toBeGreaterThan(0);
  });

  test("glucose never leads a shared picture, and the cover gives its period", () => {
    for (const period of RECAP_PERIODS) {
      for (const card of buildRecap(days, period).cards) {
        expect(`${card.share.big} ${card.share.line}`).not.toContain("Glucose");
      }
      // The saved footer says "not clinical advice": the cover's line is not a second copy.
      const cover = buildRecap(days, period).cards[0];
      expect(cover?.share.line).not.toContain("clinical advice");
      expect(cover?.share.big).toMatch(/^[A-Z]/);
    }
  });
});

describe("own baseline only (review, #1022)", () => {
  const short = days.slice(-10);

  test("a short history never compares a period with itself", () => {
    const recap = buildRecap(short, "7d");
    const headline = recap.cards.find((card) => card.kind === "headline");
    expect(headline?.kind === "headline" && headline.comparison).toBeNull();
    expect(recap.cards.some((card) => card.kind === "movers")).toBe(false);
    const heart = recap.cards.find((card) => card.kind === "heart");
    expect(heart?.kind === "heart" && heart.resting.before).toBeNull();
    expect(heart?.kind === "heart" && heart.sentence).toBe(
      "Your average resting heart rate.",
    );
  });

  test("a 30-day period with only 40 days of history has no comparison either", () => {
    const recap = buildRecap(days.slice(-40), "30d");
    expect(recap.cards.some((card) => card.kind === "movers")).toBe(false);
  });

  test("the heart sentence is a neutral number against the person's own days", () => {
    const heart = buildRecap(days, "7d").cards.find((card) => card.kind === "heart");
    expect(heart?.kind === "heart" && heart.sentence).toMatch(
      /^Your (resting heart rate was \d+ bpm (lower|higher)|HRV was \d+ ms (higher|lower)) than your previous 7 days\.$|^Your resting heart rate, on average\.$/,
    );
  });

  test("next steps come from the person's own change, not a fixed target", () => {
    const flat = days.map((day) => ({ ...day, sleepMinutes: 300, steps: 2000 }));
    const steps = buildRecap(flat, "7d").cards.find((card) => card.kind === "steps");
    const texts = steps?.kind === "steps" ? steps.steps.map((one) => one.text) : [];
    // Short sleep and few steps, but no worse than before: no "earlier" or "walk" nudge.
    expect(texts.some((text) => text.startsWith("Try lights out"))).toBe(false);
    expect(texts.some((text) => text.startsWith("Add a 15-minute walk"))).toBe(false);
    expect(texts.length).toBeGreaterThanOrEqual(2);
  });

  test("the 7 h line names its source on the receipt", () => {
    const headline = buildRecap(days, "7d").cards.find(
      (card) => card.kind === "headline",
    );
    expect(headline?.receipt?.rows).toContainEqual({
      label: "Why 7 h",
      value: "a common sleep guideline",
    });
  });
});

describe("missing bedtimes (review, #1022)", () => {
  test("no bedtimes in the last 14 days drops the rhythm card instead of drawing from Infinity", () => {
    const gone = days.map((day, i) =>
      i >= days.length - 14 ? { ...day, bedtime: null } : day,
    );
    const recap = buildRecap(gone, "30d");
    expect(recap.cards.some((card) => card.kind === "rhythm")).toBe(false);
    for (const card of recap.cards) {
      expect(JSON.stringify(card)).not.toContain("Infinity");
    }
  });
});
