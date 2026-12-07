import { describe, expect, test } from "bun:test";

import {
  recapDemoDays,
  RECAP_DEMO_LAST_DAY,
  RECAP_DEMO_LENGTH,
  type RecapDay,
} from "./recap-demo";
import { buildRecap, parsePeriod, RECAP_PERIODS } from "./recap-model";

const days = recapDemoDays();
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
  test("a week tells the story without receipts; it opens on the intro and ends on the share card", () => {
    expect(ids("7d")).toEqual([
      "intro",
      "headline",
      "sleep",
      "heart",
      "activity",
      "trail",
      "rhythm",
      "movers",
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
    expect(headline?.share.line).toBe("Asleep last night.");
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
      expect(steps?.kind === "steps" && steps.steps.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("each card keeps its colour across periods", () => {
    const stage = (period: (typeof RECAP_PERIODS)[number]) =>
      buildRecap(days, period).cards.find((card) => card.id === "sleep")?.stage;
    expect(stage("7d")).toBe(stage("6m"));
  });
});
