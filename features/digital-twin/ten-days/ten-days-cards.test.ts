import { describe, expect, test } from "bun:test";

import {
  DEMO_PERSON_A,
  DEMO_PERSON_B,
  DEMO_REFERENCE_DAY,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";

import { calendarPick } from "./ten-days-board";
import { dayCards, hourRanges, sleepScore, stepsDay } from "./ten-days-cards";

const A = demoReplayDays(DEMO_PERSON_A);

describe("sleepScore", () => {
  test("three parts out of 50, 30 and 20, adding up to the score", () => {
    const { score } = sleepScore(A, DEMO_REFERENCE_DAY);
    expect(score?.parts.map((part) => [part.label, part.max])).toEqual([
      ["Duration", 50],
      ["Bedtime", 30],
      ["Interruptions", 20],
    ]);
    expect(score?.score).toBe(score?.parts.reduce((sum, part) => sum + part.value, 0));
  });

  test("the reference night keeps its times but wakes more than usual, so it is not full marks", () => {
    const { score } = sleepScore(A, DEMO_REFERENCE_DAY);
    expect(score?.parts.map((part) => part.value)).toEqual([50, 28, 10]);
    expect(score?.score).toBe(88);
    expect(score?.band).toBe("High");
  });

  test("the ten nights spread like real ones, none a perfect 100 by default", () => {
    const scores = A.slice(-10).flatMap((one) => {
      const { score } = sleepScore(A, one.day);
      return score === null ? [] : [score.score];
    });
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(70);
    expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(15);
  });

  test("no night, no score: the reason, never a guess", () => {
    expect(sleepScore(A, "2026-10-22")).toEqual({
      score: null,
      gap: "No sleep recorded for this night.",
    });
  });

  test("fewer than 7 nights before it, no score", () => {
    const B = demoReplayDays(DEMO_PERSON_B);
    const { score, gap } = sleepScore(B, "2026-10-29");
    expect(score).toBeNull();
    expect(gap).toContain("needs 7 nights");
  });
});

describe("the day's cards", () => {
  test("heart rate hour by hour, lowest to highest, with the run's peak", () => {
    const hours = hourRanges(A.find((one) => one.day === DEMO_REFERENCE_DAY));
    expect(hours).toHaveLength(24);
    expect(Math.max(...(hours ?? []).map((hour) => hour?.max ?? 0))).toBe(172);
  });

  test("steps run up to the day's total, against the usual by the same hour", () => {
    const steps = stepsDay(A, DEMO_REFERENCE_DAY);
    expect(steps?.total).toBe(18695);
    expect(steps?.today.at(-1)?.value).toBe(18695);
    expect(steps?.usual).toHaveLength(25);
    expect(steps?.now).toBe(1);
  });

  test("a day with nothing recorded has no stages, hours or steps", () => {
    const empty = dayCards(A, "2026-10-22");
    expect([empty.stages, empty.score, empty.hours, empty.steps]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("calendarPick", () => {
  const days = ["2026-10-27", "2026-10-28", "2026-10-29"];

  test("a night shown is selected", () => {
    expect(calendarPick({ choice: "10", days, start: null, date: "2026-10-28" })).toEqual(
      {
        kind: "select",
        day: "2026-10-28",
      },
    );
  });

  test("a night outside those shown starts a range; the next pick sets it, either way round", () => {
    expect(calendarPick({ choice: "10", days, start: null, date: "2026-10-02" })).toEqual(
      {
        kind: "start",
        day: "2026-10-02",
      },
    );
    expect(
      calendarPick({ choice: "10", days, start: "2026-10-09", date: "2026-10-02" }),
    ).toEqual({
      kind: "range",
      href: "/digital-twin/your-10-days?range=custom&from=2026-10-02&to=2026-10-09",
    });
  });

  test("in Custom even a night shown starts a range", () => {
    expect(
      calendarPick({ choice: "custom", days, start: null, date: "2026-10-28" }).kind,
    ).toBe("start");
  });
});
