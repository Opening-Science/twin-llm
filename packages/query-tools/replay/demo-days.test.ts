import { describe, expect, test } from "bun:test";

import {
  DEMO_DST_DAY,
  DEMO_PERSON_A,
  DEMO_PERSON_B,
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDay,
  demoReplayDays,
} from "./demo-days";
import { isAvailable, type ReplayReading } from "./items";
import { localClock } from "./local-time";
import { DEMO_NOTICE, type ReplayDay, replayDaySchema } from "./replay-day";

const day = (subject: string, date: string): ReplayDay => {
  const found = demoReplayDay(subject, date);
  if (found === null) throw new Error(`no demo day ${subject} ${date}`);
  return found;
};

const clock = (reading: Readonly<{ at: string }>): string =>
  localClock(new Date(reading.at), DEMO_TIME_ZONE).time;

const stream = (
  one: ReplayDay,
  name: ReplayReading["stream"],
  specimen?: "blood" | "sensor",
): readonly ReplayReading[] =>
  one.readings.filter(
    (reading) =>
      reading.stream === name &&
      (specimen === undefined ||
        (reading.stream === "glucose" && reading.specimen === specimen)),
  );

const REFERENCE = day(DEMO_PERSON_A, DEMO_REFERENCE_DAY);

/** The reference day's sensor glucose at a local time; a missing one throws. */
const sensorAt = (time: string): number => {
  const found = stream(REFERENCE, "glucose", "sensor").find(
    (reading) => clock(reading) === time,
  );
  if (found === undefined || !isAvailable(found)) {
    throw new Error(`no sensor glucose at ${time}`);
  }
  return found.value;
};

describe("the demo days", () => {
  test("every day of both people parses, is synthetic and carries the notice", () => {
    const all = [...demoReplayDays(DEMO_PERSON_A), ...demoReplayDays(DEMO_PERSON_B)];
    expect(all).toHaveLength(21 + 10 + 4);
    for (const one of all) {
      expect(replayDaySchema.safeParse(one).success).toBe(true);
      expect(one.origin).toBe("synthetic_demo");
      expect(one.notice).toBe(DEMO_NOTICE);
    }
  });

  test("the same call gives the same day", () => {
    expect(day(DEMO_PERSON_A, DEMO_REFERENCE_DAY)).toEqual(REFERENCE);
  });

  test("an unknown person or day is null, never a stand-in day", () => {
    expect(demoReplayDay("synthetic-replay-z", DEMO_REFERENCE_DAY)).toBeNull();
    expect(demoReplayDay(DEMO_PERSON_A, "2026-11-30")).toBeNull();
    expect(demoReplayDay(DEMO_PERSON_B, "2026-10-20")).toBeNull();
  });
});

describe("ten distinct nights", () => {
  test("ten consecutive dates, each with its own nightly values or none at all", () => {
    expect(DEMO_TEN_DAYS).toEqual([
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
    ]);
    const nights = DEMO_TEN_DAYS.map((date) => {
      const one = day(DEMO_PERSON_A, date);
      return [
        stream(one, "resting_heart_rate")[0]?.value,
        stream(one, "hrv_rmssd")[0]?.value,
      ];
    });
    expect(nights.filter(([resting]) => resting === undefined)).toHaveLength(1);
    const recorded = nights.filter(([resting]) => resting !== undefined).map(String);
    expect(new Set(recorded).size).toBe(9);
  });

  test("22 October has nothing recorded", () => {
    const empty = day(DEMO_PERSON_A, "2026-10-22");
    expect(empty.readings).toEqual([]);
    expect(empty.events).toEqual([]);
  });

  test("21 nights of history come before the ten days: nightly values, steps and the night's sleep", () => {
    const history = demoReplayDays(DEMO_PERSON_A).filter(
      (one) => one.day < DEMO_TEN_DAYS[0]!,
    );
    expect(history).toHaveLength(21);
    expect(history[0]?.day).toBe("2026-09-29");
    for (const one of history) {
      expect([...new Set(one.readings.map((reading) => reading.stream))].sort()).toEqual([
        "hrv_rmssd",
        "resting_heart_rate",
        "steps",
      ]);
      expect(one.events.map((event) => event.id)).toEqual(["sleep-night-before"]);
    }
  });

  test("every night's synthetic stages lie inside it, Deep early and REM late", () => {
    const nights = demoReplayDays(DEMO_PERSON_A).flatMap((one) =>
      one.events.filter((event) => event.id === "sleep-night-before"),
    );
    expect(nights.length).toBeGreaterThan(25);
    for (const night of nights) {
      const stages = night.stages ?? [];
      expect(stages.length).toBeGreaterThan(8);
      expect(stages[0]?.from).toBe(night.from);
      expect(stages.at(-1)?.to).toBe(night.to);
      const minutes = (stage: string, half: "first" | "second") => {
        const middle = (Date.parse(night.from) + Date.parse(night.to)) / 2;
        return stages
          .filter((span) => span.stage === stage)
          .filter((span) =>
            half === "first" ? Date.parse(span.from) < middle : Date.parse(span.from) >= middle,
          )
          .reduce((sum, span) => sum + Date.parse(span.to) - Date.parse(span.from), 0);
      };
      expect(minutes("deep", "first")).toBeGreaterThan(minutes("deep", "second"));
      expect(minutes("rem", "second")).toBeGreaterThan(minutes("rem", "first"));
    }
  });

  test("bedtimes move night by night, except the nights the phases are written around", () => {
    const beds = demoReplayDays(DEMO_PERSON_A).flatMap((one) =>
      one.events
        .filter((event) => event.id === "sleep-night-before")
        .map((event) => [one.day, localClock(new Date(event.from), DEMO_TIME_ZONE).time]),
    );
    expect(new Set(beds.map(([, time]) => time)).size).toBeGreaterThan(5);
    expect(beds.filter(([day]) => day === DEMO_REFERENCE_DAY)).toEqual([
      [DEMO_REFERENCE_DAY, "22:45"],
    ]);
  });

  test("the same call gives the same nights", () => {
    expect(demoReplayDays(DEMO_PERSON_A)).toEqual(demoReplayDays(DEMO_PERSON_A));
  });

  test("person B has four days and no history before them", () => {
    expect(demoReplayDays(DEMO_PERSON_B).map((one) => one.day)).toEqual([
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
    ]);
  });
});

describe("the daylight-saving day", () => {
  const dst = day(DEMO_PERSON_A, DEMO_DST_DAY);

  test("25 hours of quarter-hour heart rate: 100 readings", () => {
    expect(stream(dst, "heart_rate")).toHaveLength(100);
    expect(stream(dst, "glucose", "sensor")).toHaveLength(100);
  });

  test("02:30 is read twice, once at +02:00 and once at +01:00", () => {
    const twoThirty = stream(dst, "heart_rate")
      .map((reading) => localClock(new Date(reading.at), DEMO_TIME_ZONE))
      .filter((local) => local.time === "02:30");
    expect(twoThirty.map((local) => local.offset)).toEqual(["+02:00", "+01:00"]);
  });

  test("an ordinary day has 96", () => {
    expect(stream(day(DEMO_PERSON_A, "2026-10-20"), "heart_rate")).toHaveLength(96);
  });
});

describe("the reference day holds the evidence for all sixteen phases", () => {
  test("sleep both ends, a walk, a run, four meals and winding down", () => {
    expect(
      REFERENCE.events.map((event) => [
        event.kind,
        event.activity ?? event.meal ?? event.label,
        event.provenance,
      ]),
    ).toEqual([
      ["sleep", "Sleep", "measured"],
      ["sleep", "Sleep", "measured"],
      ["activity", "walk", "measured"],
      ["activity", "run", "measured"],
      ["meal", "breakfast", "entered"],
      ["meal", "lunch", "entered"],
      ["meal", "snack", "entered"],
      ["meal", "dinner", "entered"],
      ["tag", "Winding down", "entered"],
    ]);
  });

  test("heart rate rises above 100 /min from 15:00 with almost no steps and no activity", () => {
    const window = (reading: ReplayReading): boolean =>
      clock(reading) >= "15:00" && clock(reading) < "15:45";
    expect(
      stream(REFERENCE, "heart_rate")
        .filter(window)
        .every((reading) => (reading.value ?? 0) > 100),
    ).toBe(true);
    expect(
      stream(REFERENCE, "steps")
        .filter(window)
        .every((reading) => (reading.value ?? 0) < 50),
    ).toBe(true);
  });

  test("heart rate every minute from 18:30 to 19:14, every 15 minutes elsewhere", () => {
    const fine = stream(REFERENCE, "heart_rate").filter(
      (reading) => reading.interval_min === 1,
    );
    expect(fine).toHaveLength(45);
    expect(clock(fine[0]!)).toBe("18:30");
    expect(clock(fine[fine.length - 1]!)).toBe("19:14");
    expect(stream(REFERENCE, "heart_rate")).toHaveLength(96 - 3 + 45);
  });

  test("sensor glucose rises before waking, after breakfast and after dinner", () => {
    expect(sensorAt("06:30")).toBeGreaterThan(sensorAt("04:00") + 8);
    expect(sensorAt("08:15")).toBeGreaterThan(sensorAt("07:30") + 30);
    expect(sensorAt("20:15")).toBeGreaterThan(140);
    expect(sensorAt("18:45")).toBeLessThan(sensorAt("18:00") - 10);
  });

  test("a time without a sensor value fails the check, never reads as zero", () => {
    expect(() => sensorAt("10:00")).toThrow("no sensor glucose at 10:00");
    expect(() => sensorAt("18:50")).toThrow("no sensor glucose at 18:50");
  });

  test("sensor glucose is missing from 10:00 to 10:45, with a reason and no value", () => {
    const missing = stream(REFERENCE, "glucose", "sensor").filter(
      (reading) => !isAvailable(reading),
    );
    expect(missing.map(clock)).toEqual(["10:00", "10:15", "10:30", "10:45"]);
    expect(missing.every((reading) => reading.value === null)).toBe(true);
    expect(
      missing.every((reading) => reading.missing_reason === "New sensor warming up"),
    ).toBe(true);
  });

  test("one blood glucose value, entered by the person, never mixed with the sensor", () => {
    const blood = stream(REFERENCE, "glucose", "blood");
    expect(
      blood.map((reading) => [clock(reading), reading.value, reading.provenance]),
    ).toEqual([["07:25", 98, "entered"]]);
  });
});

describe("missing, stale and partial days", () => {
  test("23 October: heart rate and steps stop at 20:00, glucose goes on", () => {
    const stale = day(DEMO_PERSON_A, "2026-10-23");
    expect(clock(stream(stale, "heart_rate").at(-1)!)).toBe("19:45");
    expect(clock(stream(stale, "steps").at(-1)!)).toBe("19:45");
    expect(clock(stream(stale, "glucose").at(-1)!)).toBe("23:45");
  });

  test("28 October: no glucose, steps or activity; heart rate, nightly values, sleep and tags", () => {
    const partial = day(DEMO_PERSON_A, "2026-10-28");
    expect(stream(partial, "glucose")).toEqual([]);
    expect(stream(partial, "steps")).toEqual([]);
    expect(partial.events.some((event) => event.kind === "activity")).toBe(false);
    expect(stream(partial, "heart_rate")).toHaveLength(96);
    expect(stream(partial, "resting_heart_rate").map((one) => one.value)).toEqual([57]);
    expect(stream(partial, "hrv_rmssd").map((one) => one.value)).toEqual([55]);
    expect(
      partial.events.filter((event) => event.kind === "sleep").map((event) => event.id),
    ).toEqual(["sleep-night-before", "sleep-night-after"]);
  });
});
