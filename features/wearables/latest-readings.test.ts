import { describe, expect, test } from "bun:test";

import { firstLinkedReadings, latestReadings } from "./latest-readings";
import type { Summary } from "./metric-utils";

/** Synthetic values only. */
const summary = (metrics: readonly Record<string, unknown>[]): Summary =>
  ({
    window: { startDate: "2026-12-25", endDate: "2027-01-01" },
    metrics: metrics.map((metric) => ({ label: "", ...metric })),
  }) as unknown as Summary;

const night = (date: string, value: number, period = "long_sleep") => ({
  key: `sleep.duration.${period}.${date}`,
  value,
  date,
  unit: "min",
});

const NOTHING = { oura: null, whoop: null, "google-health": null };

describe("the newest reading of each kind", () => {
  test("takes the newest night, and the night rather than a nap", () => {
    const [sleep] = latestReadings(
      "oura",
      summary([
        night("2027-01-01", 444),
        night("2027-01-01", 20, "late_nap"),
        night("2026-12-31", 400),
      ]),
    );
    expect(sleep).toMatchObject({
      area: "sleep",
      text: "7 hr 24 min",
      short: "7:24",
      date: "2027-01-01",
      source: "Oura",
    });
  });

  test("a kind with no reading is left out, never filled in", () => {
    const shown = latestReadings(
      "oura",
      summary([{ key: "activity.steps.2026-12-31", value: 8412, date: "2026-12-31" }]),
    );
    expect(shown.map(({ area, text }) => [area, text])).toEqual([["activity", "8,412"]]);
    expect(latestReadings("oura", summary([]))).toEqual([]);
  });

  test("a weight that is not in kilograms is not shown as kilograms", () => {
    const weight = (unit: string) =>
      latestReadings(
        "google-health",
        summary([
          { key: "google.weight.2026-12-30", value: 68.1, date: "2026-12-30", unit },
        ]),
      );
    expect(weight("kg")).toMatchObject([{ area: "weight", text: "68.1 kg" }]);
    expect(weight("lb")).toEqual([]);
  });

  test("a wearable that is not linked is never read", () => {
    const summaries = { ...NOTHING, oura: summary([night("2027-01-01", 444)]) };
    const linked = { oura: false, whoop: true, "google-health": false };
    expect(firstLinkedReadings(linked, summaries)).toEqual([]);
    expect(firstLinkedReadings({ ...linked, oura: true }, summaries)).toHaveLength(1);
  });
});
