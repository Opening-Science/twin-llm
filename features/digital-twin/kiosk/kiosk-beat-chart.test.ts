import { describe, expect, test } from "bun:test";

import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { beatCategory, beatLine, inNight, kioskBeatChart } from "./kiosk-beat-chart";

const day = mockKioskDay("without_diabetes");
const night = mockNight();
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

  test("without a night, the same beat draws heart rate", () => {
    expect(kioskBeatChart(day, at("03:00", "heart_rate"), null).kind).toBe("range");
  });

  test("heart rate shows the day so far, three hours a bar", () => {
    const chart = kioskBeatChart(day, at("13:00", "heart_rate"), night);
    expect(chart.kind).toBe("range");
    if (chart.kind !== "range") return;
    expect(chart.unit).toBe("/min");
    expect(chart.buckets).toHaveLength(8);
    // 06:30 70 and 07:30 64 share 06:00–09:00; 12:30 68 and 13:00 100 share 12:00–15:00.
    expect(chart.buckets[2]).toEqual({ min: 64, max: 70 });
    expect(chart.buckets[4]).toEqual({ min: 68, max: 100 });
    // Nothing after the beat.
    expect(chart.buckets.slice(5).every((bucket) => bucket === null)).toBe(true);
  });

  test("glucose reads only glucose beats of the same specimen", () => {
    const chart = kioskBeatChart(day, at("20:30", "glucose"), night);
    if (chart.kind !== "range") throw new Error("expected range bars");
    expect(chart.unit).toBe("mg/dL");
    expect(chart.buckets[6]).toEqual({ min: 100, max: 175 });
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
    expect(beatLine(worth)).toMatchObject({ source: "derived", tag: "derived" });
  });
});
