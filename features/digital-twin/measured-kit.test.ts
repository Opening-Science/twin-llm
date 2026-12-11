import { describe, expect, test } from "bun:test";

import { BASELINE_MIN_NIGHTS } from "@/packages/query-tools/replay/baseline";

import { hasMeasured, measuredKit } from "./measured-kit";

const m = (key: string, date: string, value: number) => ({
  key: `${key}${date}`,
  date,
  value,
});

describe("measuredKit", () => {
  test("a Whoop-only person gets resting HR, HRV and sleep performance, latest against the days before", () => {
    const earlier = Array.from({ length: BASELINE_MIN_NIGHTS }, (_, i) =>
      m(
        "whoop.recovery.rhr.",
        `2026-11-${String(10 + i).padStart(2, "0")}`,
        i % 2 ? 50 : 54,
      ),
    );
    const kit = measuredKit([
      ...earlier,
      m("whoop.recovery.rhr.", "2026-11-26", 52),
      m("whoop.recovery.hrv.", "2026-11-26", 34),
      m("whoop.sleep.performance.", "2026-11-26", 82),
    ]);
    expect(kit.resting.value).toBe(52);
    // Median of 54, 50, 54, 50, 54, 50, 54.
    expect(kit.resting.usual).toBe(54);
    expect(kit.resting.day).toBe("2026-11-26");
    expect(kit.hrv).toEqual({ value: 34, usual: null, day: "2026-11-26" });
    expect(kit.score.value).toBe(82);
    expect(kit.steps).toEqual({ value: null, usual: null, day: null });
    expect(hasMeasured(kit)).toBe(true);
  });

  test("Oura wins over Whoop, so a card never mixes devices", () => {
    const kit = measuredKit([
      m("sleep.hrv.", "2026-12-08", 70),
      m("whoop.recovery.hrv.", "2026-12-09", 34),
    ]);
    expect(kit.hrv.value).toBe(70);
  });

  test("a heart rate of 0 is a missing night; 0 steps is a reading", () => {
    const kit = measuredKit([
      m("sleep.hr.", "2026-12-08", 55),
      m("sleep.hr.", "2026-12-09", 0),
      m("activity.steps.", "2026-12-09", 0),
    ]);
    expect(kit.resting).toEqual({ value: 55, usual: null, day: "2026-12-08" });
    expect(kit.steps.value).toBe(0);
  });

  test("no metrics, nothing measured", () => {
    expect(hasMeasured(measuredKit([]))).toBe(false);
  });
});
