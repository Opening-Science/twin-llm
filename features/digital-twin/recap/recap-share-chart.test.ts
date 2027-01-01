import { describe, expect, test } from "bun:test";

import { hoursMinutes } from "@/infrastructure/charts/kit";
import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { dayCards } from "@/packages/query-tools/replay/sleep-cards";

import { recapDemoDays } from "./recap-demo";
import { buildRecap, RECAP_PERIODS, type RecapCard } from "./recap-model";
import {
  chartHeight,
  chartPaintOf,
  drawShareChart,
  type ShareChart,
  shareChartOf,
} from "./recap-share-chart";

const night = dayCards(demoReplayDays(DEMO_PERSON_A), DEMO_TEN_DAYS.at(-1)!);
const lastNight = { stages: night.stages, score: night.score };
const cardsOf = (period: (typeof RECAP_PERIODS)[number]) =>
  buildRecap(recapDemoDays(), period, lastNight).cards;
const card = (kind: RecapCard["kind"]) =>
  cardsOf("30d").find((one) => one.kind === kind)!;

const paint = chartPaintOf((_name, fallback) => fallback, {
  ink: "#fff",
  soft: "#ccc",
  font: "sans-serif",
  mono: "monospace",
  accent: "#aa95e8",
});

/** A canvas context that takes every call and remembers the text it was asked to write. */
const recorder = () => {
  const written: string[] = [];
  const context = new Proxy(
    { written },
    {
      get: (target, key) =>
        key === "written"
          ? target.written
          : key === "fillText"
            ? (words: string) => written.push(words)
            : key === "measureText"
              ? (words: string) => ({ width: words.length * 10 })
              : () => undefined,
      set: () => true,
    },
  );
  return context as unknown as CanvasRenderingContext2D & { written: string[] };
};

describe("shareChartOf", () => {
  test("each card with a chart on screen saves that chart", () => {
    expect(shareChartOf(card("sleep"), false, hoursMinutes)?.kind).toBe("stages");
    expect(shareChartOf(card("heart"), false, hoursMinutes)?.kind).toBe("heart");
    expect(shareChartOf(card("activity"), false, hoursMinutes)?.kind).toBe("bars");
    expect(shareChartOf(card("rhythm"), false, hoursMinutes)?.kind).toBe("bedtimes");
    expect(shareChartOf(card("headline"), false, hoursMinutes)?.kind).toBe("dots");
    expect(shareChartOf(card("receipts"), false, hoursMinutes)?.kind).toBe("receipts");
  });

  test("the walk, the poster and the cards with no chart save without one", () => {
    for (const kind of ["intro", "guess", "trail", "movers", "steps", "share"] as const) {
      const one = cardsOf("30d").find((c) => c.kind === kind);
      if (one) expect(shareChartOf(one, false, hoursMinutes)).toBeNull();
    }
  });

  test("the sleep chart carries the night's stages and each lane's total", () => {
    const chart = shareChartOf(card("sleep"), false, hoursMinutes);
    expect(chart?.kind === "stages" && chart.spans.length).toBeGreaterThan(0);
    expect(chart?.kind === "stages" && chart.totals?.deep).toBe(
      hoursMinutes(Math.round(night.stages!.minutes.deep)),
    );
  });

  test("Hide numbers takes every number off every chart's words", () => {
    for (const period of RECAP_PERIODS) {
      for (const one of cardsOf(period)) {
        const chart = shareChartOf(one, true, hoursMinutes);
        if (!chart) continue;
        const context = recorder();
        drawShareChart(
          { getContext: () => context },
          chart,
          { x: 0, y: 0, width: 888, height: 600 },
          paint,
        );
        for (const words of context.written) expect(words).not.toMatch(/\d/);
      }
    }
  });
});

describe("drawShareChart", () => {
  test("draws every chart of every period without failing, inside a sensible height", () => {
    for (const period of RECAP_PERIODS) {
      for (const one of cardsOf(period)) {
        const chart: ShareChart | null = shareChartOf(one, false, hoursMinutes);
        if (!chart) continue;
        const height = chartHeight(chart, 888);
        expect(height).toBeGreaterThan(0);
        expect(height).toBeLessThan(1200);
        expect(() =>
          drawShareChart(
            { getContext: () => recorder() },
            chart,
            { x: 96, y: 600, width: 888, height },
            paint,
          ),
        ).not.toThrow();
      }
    }
  });

  test("the heart chart writes resting and before with their units", () => {
    const chart = shareChartOf(card("heart"), false, hoursMinutes)!;
    const context = recorder();
    drawShareChart(
      { getContext: () => context },
      chart,
      { x: 0, y: 0, width: 888, height: 420 },
      paint,
    );
    expect(context.written).toContain("Resting");
    expect(context.written).toContain("bpm");
  });
});

describe("a subject's saved charts", () => {
  test("never write the subject's name", () => {
    for (const period of RECAP_PERIODS) {
      const recap = buildRecap(recapDemoDays(), period, lastNight, undefined, undefined, {
        kind: "subject",
        name: "Alex",
      });
      for (const one of recap.cards) {
        const chart = shareChartOf(one, false, hoursMinutes);
        if (!chart) continue;
        const context = recorder();
        drawShareChart(
          { getContext: () => context },
          chart,
          { x: 0, y: 0, width: 888, height: 700 },
          paint,
        );
        for (const words of context.written) expect(words).not.toContain("Alex");
      }
    }
  });
});

describe("what the bars and bedtimes say", () => {
  test("weekly bars are named by the week's first day, monthly ones by the month", () => {
    const weeks = shareChartOf(card("activity"), false, hoursMinutes);
    expect(
      weeks?.kind === "bars" &&
        weeks.bars.letters.every((l) => /^\d+ [A-Z][a-z]{2}$/.test(l)),
    ).toBe(true);
    const months = buildRecap(recapDemoDays(), "6m", lastNight).cards.find(
      (c) => c.kind === "activity",
    )!;
    const monthly = shareChartOf(months, false, hoursMinutes);
    expect(
      monthly?.kind === "bars" &&
        monthly.bars.letters.every((l) => /^[A-Z][a-z]{2}$/.test(l)),
    ).toBe(true);
  });

  test("the receipts' sentence names how the bars are grouped", () => {
    // A week or less has no receipts card; a month is by week, longer by month.
    expect(card("receipts").share.line).toMatch(/^Week by week/);
    expect(cardsOf("6m").find((c) => c.kind === "receipts")?.share.line).toMatch(
      /^Month by month/,
    );
  });

  test("the bedtime bars carry a caption that says what they show", () => {
    const chart = shareChartOf(card("rhythm"), false, hoursMinutes);
    expect(chart?.kind === "bedtimes" && chart.caption).toContain(
      "a taller bar is a later night",
    );
    expect(chart?.kind === "bedtimes" && chart.caption).toMatch(
      /^The last fourteen nights/,
    );
  });

  test("week bars are whole weeks: a stub of a day or two before them is left off", () => {
    // Thirty days are four whole weeks and two days; the two days get no bar of their own.
    const activity = card("activity");
    expect(activity.kind === "activity" && activity.bars.letters).toHaveLength(4);
    expect(
      activity.kind === "activity" &&
        activity.bars.readouts.every((one) => one === null || one.startsWith("Week of ")),
    ).toBe(true);
  });

  test("the receipt names a stub before the whole weeks by its dates, not as a week", () => {
    const rows = card("activity").receipt?.breakdown ?? [];
    expect(rows).toHaveLength(5);
    expect(rows[0]?.label).toMatch(/^\d+ \w+ – \d+ \w+$/);
    expect(rows.slice(1).every((row) => row.label.startsWith("Week of "))).toBe(true);
  });

  test("What moved says by how much, and against what", () => {
    const moved = cardsOf("30d").find((c) => c.kind === "movers");
    expect(moved?.share.line).toMatch(/^(Up|Down) .+ against .+\.$/);
    expect(moved?.share.line).not.toContain(moved?.share.big);
  });
});

describe("a saved card's chart paints in the area colours", () => {
  test("sleep violet, heart and HRV red, steps amber, read from the card", () => {
    const asked: string[] = [];
    const paint = chartPaintOf(
      (name, fallback) => {
        asked.push(name);
        return name.startsWith("--area-") ? name : fallback;
      },
      { ink: "#fff", soft: "#ccc", font: "sans", mono: "mono", accent: "#f00" },
    );
    expect(paint.series).toEqual({
      sleep: "--area-sleep",
      heart: "--area-heart",
      hrv: "--area-heart",
      steps: "--area-activity",
    });
    expect(asked).not.toContain("--chart-3");
    expect(asked).not.toContain("--chart-4");
  });
});
