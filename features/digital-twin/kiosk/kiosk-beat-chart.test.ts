import { describe, expect, test } from "bun:test";

import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import {
  beatCategory,
  beatLine,
  inNight,
  kioskBeatChart,
  visitorSentence,
} from "./kiosk-beat-chart";

const day = mockKioskDay("without_diabetes");
const night = mockNight();
const readings = mockDayReadings("blood");
const at = (time: string, measure: string) =>
  day.beats.findIndex((beat) => beat.time === time && beat.measure === measure);

describe("kioskBeatChart", () => {
  test("a beat in the night draws the night's stages and score", () => {
    const chart = kioskBeatChart(day, at("03:00", "heart_rate"), night);
    expect(chart.kind).toBe("sleep");
    if (chart.kind !== "sleep") return;
    expect(chart.axis).toEqual(["23:10", "06:30"]);
    expect(chart.score).toBe(86);
    expect(beatCategory(day.beats[at("03:00", "heart_rate")]!, chart)).toBe("sleep");
  });

  test("glucose shows every reading so far, a rise to the 08:15 peak", () => {
    const chart = kioskBeatChart(day, at("08:15", "glucose"), night, readings);
    // Glucose keeps chart-2's ochre; activity's amber is for steps and workouts.
    expect(beatCategory(day.beats[at("08:15", "glucose")]!, chart)).toBe("glucose");
    if (chart.kind !== "bars") throw new Error("expected bars");
    expect(chart.values).toEqual([85, 95, 95, 135]);
    expect(chart.from).toBe("03:00");
    expect(chart.before).toEqual({ time: "07:30", value: 95 });
    expect(chart.now).toEqual({ time: "08:15", value: 135 });
    expect(chart.unit).toBe("mg/dL");
  });

  test("heart rate runs from the night to now", () => {
    const chart = kioskBeatChart(day, at("18:45", "heart_rate"), night, readings);
    if (chart.kind !== "bars") throw new Error("expected bars");
    expect(chart.values).toEqual([52, 70, 64, 95, 66, 88, 68, 100, 68, 160, 85]);
    expect(chart.floor).toBe(40);
  });

  test("the two numbers move the way the words say, at every beat", () => {
    for (const specimen of ["blood", "sensor", "both"] as const) {
      const readings = mockDayReadings(specimen);
      for (const profile of ["without_diabetes", "with_diabetes"] as const) {
        const mock = mockKioskDay(profile, specimen);
        const wrong = mock.beats.flatMap((beat, index) => {
          const chart = kioskBeatChart(mock, index, null, readings);
          if (chart.kind !== "bars" || beat.direction === "steady") return [];
          const moved = chart.now.value > chart.before.value ? "up" : "down";
          return moved === beat.direction && chart.now.value === beat.value
            ? []
            : [`${beat.time} ${beat.line}: ${chart.before.value}, ${chart.now.value}`];
        });
        expect(wrong).toEqual([]);
      }
    }
  });

  test("never a chart of one point", () => {
    const first = kioskBeatChart(day, at("03:00", "heart_rate"), null, readings);
    expect(first.kind).toBe("none");
  });

  test("without readings, the beats' own values stand in", () => {
    const chart = kioskBeatChart(day, at("20:30", "glucose"), night);
    if (chart.kind !== "bars") throw new Error("expected bars");
    expect(chart.values).toEqual([135, 92, 100, 175]);
  });

  test("a narrated beat has no chart", () => {
    expect(kioskBeatChart(day, at("08:15", "insulin"), night).kind).toBe("none");
  });

  test("the night may cross midnight", () => {
    expect(inNight("23:30", night)).toBe(true);
    expect(inNight("06:30", night)).toBe(false);
    expect(inNight("22:30", night)).toBe(false);
  });
});

describe("visitorSentence", () => {
  test("drops the threshold's placeholder note and keeps the rest", () => {
    expect(
      visitorSentence("Blood glucose above 140 mg/dL (placeholder, without diabetes)."),
    ).toBe("Blood glucose above 140 mg/dL.");
  });

  test("says a stretch past the threshold as one plain sentence", () => {
    for (const [name, measure] of [
      ["Blood sugar", "Blood glucose"],
      ["Sensor glucose", "Sensor glucose"],
    ]) {
      expect(
        visitorSentence(
          `${name} stays past the threshold for a while. ${measure} above 140 mg/dL (placeholder, without diabetes).`,
        ),
      ).toBe(`${name} stays above the limit for a while: over 140 mg/dL.`);
    }
  });

  test("keeps a range as its own sentence", () => {
    expect(
      visitorSentence(
        "Blood sugar stays past the threshold for a while. Blood glucose outside 70–180 mg/dL (placeholder consensus range, with diabetes).",
      ),
    ).toBe(
      "Blood sugar stays above the limit for a while. Blood glucose outside 70–180 mg/dL.",
    );
  });
});

describe("beatLine", () => {
  test("moves the source to the tag and keeps the day's words", () => {
    const mock = beatLine(day.beats[at("03:00", "heart_rate")]!);
    expect(mock).toEqual({
      value: "Heart rate steady · about 52 /min",
      source: "illustrative, not measured",
      tag: "synthetic",
    });
    expect(beatLine(day.beats[at("08:15", "insulin")]!).tag).toBe("narrated");
    const worth = day.beats.find((beat) => beat.worth_a_look)!;
    expect(beatLine(worth)).toMatchObject({
      source: "worked out from synthetic readings",
      tag: "derived",
    });
  });
});
