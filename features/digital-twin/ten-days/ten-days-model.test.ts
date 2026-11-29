import { describe, expect, test } from "bun:test";

import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { nightSummaries } from "@/packages/query-tools/replay/nights";

import {
  compactDayLabel,
  inBpm,
  isFlagged,
  labelledDate,
  labelledPoints,
  nightDetail,
  signedBpm,
  stepIndex,
  tenDayColumns,
} from "./ten-days-model";
import { stripScale } from "./ten-days-scale";

const NIGHTS = nightSummaries(
  demoReplayDays(DEMO_PERSON_A),
  { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE, origin: "synthetic_demo" },
  DEMO_TEN_DAYS,
);

describe("tenDayColumns", () => {
  test("one column per demo night, with the night's own values or null", () => {
    expect(
      tenDayColumns(NIGHTS).map((c) => [
        c.day,
        c.weekday,
        c.date,
        c.resting,
        c.hrv,
        c.status,
      ]),
    ).toEqual([
      ["2026-10-20", "Tue", "20 Oct", 54, 62, "usual"],
      ["2026-10-21", "Wed", "21 Oct", 55, 58, "usual"],
      ["2026-10-22", "Thu", "22 Oct", null, null, "insufficient_data"],
      ["2026-10-23", "Fri", "23 Oct", 53, 65, "usual"],
      ["2026-10-24", "Sat", "24 Oct", 61, 48, "notable"],
      ["2026-10-25", "Sun", "25 Oct", 56, 57, "usual"],
      ["2026-10-26", "Mon", "26 Oct", 60, 50, "notable"],
      ["2026-10-27", "Tue", "27 Oct", 62, 46, "worth_a_look"],
      ["2026-10-28", "Wed", "28 Oct", 57, 55, "usual"],
      ["2026-10-29", "Thu", "29 Oct", 54, 60, "usual"],
    ]);
  });

  test("the usual band comes from the summary", () => {
    expect(tenDayColumns(NIGHTS)[0]!.restingBand).toEqual({ low: 52.5, high: 55.5 });
  });

  test("the day row's short label is the weekday and the day of the month", () => {
    expect(tenDayColumns(NIGHTS).map((c) => `${c.weekday} ${c.dayOfMonth}`)).toEqual([
      "Tue 20",
      "Wed 21",
      "Thu 22",
      "Fri 23",
      "Sat 24",
      "Sun 25",
      "Mon 26",
      "Tue 27",
      "Wed 28",
      "Thu 29",
    ]);
  });
});

describe("nightDetail", () => {
  test("a raised night: measured and derived values, each with its source or rule", () => {
    const detail = nightDetail(NIGHTS[7]!);
    expect(detail.title).toBe("Tue 27 Oct 2026");
    expect(detail.status).toEqual({
      words: "Worth a look",
      tone: "neutral",
      reason: "+8 bpm against the baseline, the second night in a row.",
      note: "A night to look at, not a verdict on the person.",
    });
    expect(detail.sentence).toBe(
      "Resting heart rate 62 bpm, 8 bpm above the personal baseline of 54 bpm. Second raised night in a row.",
    );
    expect(
      detail.lines.map((l) => [l.label, l.value, l.provenance, l.note, l.rule]),
    ).toEqual([
      ["Resting heart rate", "62 bpm", "measured", "Synthetic ring (demo)", null],
      [
        "Difference from usual",
        "+8 bpm",
        "derived",
        null,
        "This night's resting heart rate less the personal baseline median.",
      ],
      ["HRV", "46 ms", "measured", "Synthetic ring (demo)", null],
      [
        "Lowest in the night",
        "58 bpm",
        "derived",
        null,
        "The lowest heart rate recorded in the night before waking.",
      ],
      [
        "Highest in the day",
        "172 bpm",
        "derived",
        null,
        "The highest heart rate recorded on this day.",
      ],
      ["Steps", "18,695", "derived", null, "The sum of the steps recorded on this day."],
      [
        "Walk and run",
        "45 min walk · 45 min run",
        "derived",
        null,
        "Minutes of the walks and runs the device recorded on this day.",
      ],
    ]);
  });

  test("a night with nothing recorded shows dashes and reasons, never zero", () => {
    const detail = nightDetail(NIGHTS[2]!);
    expect(detail.lines.map((l) => [l.value, l.provenance, l.note])).toEqual([
      ["—", null, "No resting heart rate recorded this night."],
      ["—", null, "No resting heart rate recorded this night."],
      ["—", null, "No HRV recorded this night."],
      ["—", null, "No sleep recorded for this night."],
      ["—", null, "No heart rate recorded on this day."],
      ["—", null, "No steps recorded on this day."],
      ["—", null, "No activity recorded on this day."],
    ]);
    expect(detail.sources).toBe("No device recorded this day.");
  });
});

describe("inBpm", () => {
  test("writes the stored /min unit as bpm, and leaves other text alone", () => {
    expect([inBpm("62 /min, 8 /min above"), inBpm("46 ms")]).toEqual([
      "62 bpm, 8 bpm above",
      "46 ms",
    ]);
  });
});

describe("signedBpm", () => {
  test("signs whole differences with a true minus", () => {
    expect([signedBpm(8), signedBpm(-2.4), signedBpm(0.2)]).toEqual([
      "+8 bpm",
      "−2 bpm",
      "0 bpm",
    ]);
  });
});

describe("stepIndex", () => {
  test("arrows move one night and stop at the ends; Home and End jump", () => {
    expect([
      stepIndex("ArrowRight", 3, 10),
      stepIndex("ArrowLeft", 3, 10),
      stepIndex("ArrowRight", 9, 10),
      stepIndex("ArrowLeft", 0, 10),
      stepIndex("Home", 5, 10),
      stepIndex("End", 5, 10),
      stepIndex("Enter", 5, 10),
    ]).toEqual([4, 2, 9, 0, 0, 9, null]);
  });
});

describe("stripScale", () => {
  test("maps the padded range onto the strip, highest at the top", () => {
    const scale = stripScale([50, 60], 0, 120);
    expect([scale(49), scale(55), scale(61)]).toEqual([120, 60, 0]);
  });
});

describe("label thinning", () => {
  const values = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      index === 3 ? null : 50 + ((index * 7) % 11),
    );

  test("up to 14 nights every point with a value and every date is labelled", () => {
    expect([...labelledPoints(values(10), 2)].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 4, 5, 6, 7, 8, 9,
    ]);
    expect(Array.from({ length: 7 }, (_, index) => labelledDate(7, index, 0))).toEqual(
      Array.from({ length: 7 }, () => true),
    );
  });

  test("over 14 nights only the selected, the lowest and the highest show a number", () => {
    const thirty = values(30);
    const shown = labelledPoints(thirty, 20);
    const present = thirty.filter((value): value is number => value !== null);
    expect(shown.has(20)).toBe(true);
    expect(shown.has(thirty.indexOf(Math.min(...present)))).toBe(true);
    expect(shown.has(thirty.indexOf(Math.max(...present)))).toBe(true);
    expect(shown.size).toBeLessThanOrEqual(3);
  });

  test("a selected night with no value gets no number", () => {
    expect(labelledPoints(values(30), 3).has(3)).toBe(false);
  });

  test("over 14 nights every seventh date back from the last, and the selected one", () => {
    const dates = Array.from({ length: 30 }, (_, index) => index).filter((index) =>
      labelledDate(30, index, 10),
    );
    expect(dates).toEqual([1, 8, 10, 15, 22, 29]);
  });
});

describe("compact strip", () => {
  const column = {
    day: "2026-10-27",
    weekday: "Tue",
    dayOfMonth: "27",
    date: "27 Oct",
    resting: 62,
    hrv: 46,
    restingBand: null,
    hrvBand: null,
    status: "worth_a_look",
    statusWords: "Worth a look",
  } as const;

  test("a square's label says the date, the resting heart rate and the status", () => {
    expect(compactDayLabel(column)).toBe("Tue 27 Oct 2026: 62 bpm, Worth a look");
    expect(compactDayLabel({ ...column, resting: null, statusWords: "No data" })).toBe(
      "Tue 27 Oct 2026: —, No data",
    );
  });

  test("only Notable and Worth a look get the dot", () => {
    expect(isFlagged("notable")).toBe(true);
    expect(isFlagged("worth_a_look")).toBe(true);
    expect(isFlagged("usual")).toBe(false);
    expect(isFlagged("insufficient_data")).toBe(false);
  });
});
