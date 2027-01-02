import { describe, expect, test } from "bun:test";

import { spokenUnits } from "./spoken-units";

describe("spokenUnits", () => {
  test("English units after a number become words", () => {
    expect(
      spokenUnits(
        "Resting heart rate 58 bpm, glucose 5.4 mmol/L (97 mg/dL), weight 72.5 kg, sleep 7 h, HRV 42 ms, 12% body fat, 37.1°C.",
        "en",
      ),
    ).toBe(
      "Resting heart rate 58 beats per minute, glucose 5.4 millimoles per litre (97 milligrams per decilitre), weight 72.5 kilograms, sleep 7 hours, HRV 42 milliseconds, 12 per cent body fat, 37.1 degrees Celsius.",
    );
  });

  test("German units, a decimal comma, ranges and a blood pressure", () => {
    expect(
      spokenUnits(
        "Ruhepuls 58–64 bpm, Blutzucker 5.4 mmol/L, Blutdruck 118/76 mmHg.",
        "de",
      ),
    ).toBe(
      "Ruhepuls 58 bis 64 Schläge pro Minute, Blutzucker 5,4 Millimol pro Liter, Blutdruck 118 zu 76 Millimeter Quecksilbersäule.",
    );
  });

  test("an English blood pressure and range", () => {
    expect(spokenUnits("118/76 mmHg, between 58-64 bpm", "en")).toBe(
      "118 over 76 millimetres of mercury, between 58 to 64 beats per minute",
    );
  });

  test("words that only look like units stay", () => {
    expect(spokenUnits("He has 2 hearts and 3 hmm, ms Smith, 5 kgs", "en")).toBe(
      "He has 2 hearts and 3 hmm, ms Smith, 5 kgs",
    );
  });

  test("a date or fraction that is not a pressure stays", () => {
    expect(spokenUnits("On 3/4 of days", "en")).toBe("On 3/4 of days");
    expect(spokenUnits("On 2026-11-18 it was 60-62 bpm", "en")).toBe(
      "On 2026-11-18 it was 60 to 62 beats per minute",
    );
  });

  test("a German date or clock time keeps its dots; only a decimal gets the comma", () => {
    expect(
      spokenUnits("Am 18.11.2026 um 7.30 Uhr lag der Blutzucker bei 5.4 mmol/L.", "de"),
    ).toBe("Am 18.11.2026 um 7.30 Uhr lag der Blutzucker bei 5,4 Millimol pro Liter.");
    expect(spokenUnits("Von 7.30–8.15 Uhr, ab 22.45 ruhig.", "de")).toBe(
      "Von 7.30 bis 8.15 Uhr, ab 22.45 ruhig.",
    );
  });

  test("German beats take the case of the word before them", () => {
    const said = (text: string) => spokenUnits(text, "de");
    for (const before of [
      "Dein Puls lag bei 58",
      "Bei rund 58",
      "mit durchschnittlich nur 58,5",
      "ein Mittel von 58",
      "zwischen 58 und 64",
      "von 58 bis 64",
      "im Vergleich zu 58",
      "bei über 90",
      "von über 100",
      "bei unter 60",
      "mit fast 90",
      "bei gut 60",
      "bei weniger als 60",
      "mit mehr als 100",
      "bei im Schnitt 58",
      "bei bis zu 120",
      "bei 58 oder 64",
      "gegenüber 58",
    ]) {
      expect(said(`${before} bpm`)).toBe(`${before} Schlägen pro Minute`);
    }
    for (const before of [
      "Im Schnitt 58",
      "stieg auf 90",
      "sank um 5",
      "bis zu 120",
      "über 90",
      "unter 60",
      "mehr als 100",
      "dabei 58",
      "von 72 auf 58",
    ]) {
      expect(said(`${before} bpm`)).toBe(`${before} Schläge pro Minute`);
    }
    expect(said("fiel von 72 bpm auf 58 bpm, bei 1 bpm")).toBe(
      "fiel von 72 Schlägen pro Minute auf 58 Schläge pro Minute, bei 1 Schlag pro Minute",
    );
    for (const word of ["und", "bis"]) {
      expect(said(`zwischen 58 bpm ${word} 64 bpm`)).toBe(
        `zwischen 58 Schlägen pro Minute ${word} 64 Schlägen pro Minute`,
      );
    }
    expect(said("bei 58–64 bpm")).toBe("bei 58 bis 64 Schlägen pro Minute");
  });

  test("an English clock time is said as one", () => {
    expect(spokenUnits("Lowest at 03:00, 12:30 and 00:15, up before 06:05.", "en")).toBe(
      "Lowest at 3 AM, 12:30 PM and 12:15 AM, up before 6:05 AM.",
    );
    expect(
      spokenUnits(
        "Asleep since 00:00, out until 12:00, up at 07:00 am. Then rest.",
        "en",
      ),
    ).toBe("Asleep since midnight, out until noon, up at 7 AM. Then rest.");
  });

  test("a length of time, seconds and a timestamp are not clock times", () => {
    const text = "Slept 07:30 hours, ran 00:42:10, noted 2026-11-18T03:00, ratio 3:10";
    expect(spokenUnits(text, "en")).toBe(text);
    expect(spokenUnits("Um 03:00 Uhr", "de")).toBe("Um 03:00 Uhr");
  });

  test("a time that may be a length keeps its digits", () => {
    for (const text of [
      "Deep sleep: 01:12",
      "You slept 07:30",
      "REM went from 00:42 to 01:12.",
      "Sleep stayed at 07:10.",
      "Your average was around 06:50.",
      "It rose by 00:45.",
      "Awake for 00:42",
      "You slept around 07:10 a night.",
      "Time asleep rose from 06:30 to 07:15.",
      "You slept between 06:30 and 07:40 on most nights.",
      "You exercised for around 01:15.",
      "Your workouts went from 00:45 to 01:10.",
      "You slept from 22:45 to 06:05",
    ]) {
      expect(spokenUnits(text, "en")).toBe(text);
    }
    expect(spokenUnits("It was lowest at 03:00, at 51 bpm.", "en")).toBe(
      "It was lowest at 3 AM, at 51 beats per minute.",
    );
    expect(spokenUnits("It stayed at 07:10, at 51 bpm.", "en")).toBe(
      "It stayed at 07:10, at 51 beats per minute.",
    );
    expect(spokenUnits("Your pulse was lowest at 03:00", "en")).toBe(
      "Your pulse was lowest at 3 AM",
    );
    expect(spokenUnits("Deep sleep: 01:12. Lowest heart rate at 03:00.", "en")).toBe(
      "Deep sleep: 01:12. Lowest heart rate at 3 AM.",
    );
    expect(spokenUnits("Deep sleep 01:12\nYour pulse was lowest at 03:00", "en")).toBe(
      "Deep sleep 01:12\nYour pulse was lowest at 3 AM",
    );
  });

  test("exactly 1 takes the singular", () => {
    expect(spokenUnits("1 h, 1 min, 1 kcal, 1 bpm and 1.5 h, 21 h", "en")).toBe(
      "1 hour, 1 minute, 1 kilocalorie, 1 beat per minute and 1.5 hours, 21 hours",
    );
    expect(spokenUnits("1 h und 1 min, 1 kg, 11 h", "de")).toBe(
      "1 Stunde und 1 Minute, 1 Kilogramm, 11 Stunden",
    );
  });
});
