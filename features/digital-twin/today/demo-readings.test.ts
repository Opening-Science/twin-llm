import { expect, test } from "bun:test";

import { recapDemoDays, RECAP_DEMO_LAST_DAY } from "../recap/recap-demo";
import { demoReadings, pageReadings } from "./demo-readings";

test("the synthetic person's newest readings are the Recap's own last day", () => {
  const day = recapDemoDays().at(-1)!;
  const readings = demoReadings();
  expect(readings.map(({ area }) => area)).toEqual(["sleep", "heart", "activity"]);
  expect(readings.every(({ date }) => date === RECAP_DEMO_LAST_DAY)).toBe(true);
  expect(readings.every(({ source }) => source === "Synthetic person")).toBe(true);
  expect(readings[1]!.short).toBe(String(day.restingHr));
});

const NONE = { oura: false, whoop: false, "google-health": false };
const NOTHING = { oura: null, whoop: null, "google-health": null };

test("personal mode never shows the synthetic person's readings", () => {
  for (const linked of [NONE, { ...NONE, oura: true }])
    expect(
      pageReadings({ linked, summaries: NOTHING, dataMode: "personal" }),
    ).toMatchObject({ synthetic: false, readings: [] });
});

test("in synthetic mode they stand in only while nothing is linked", () => {
  const show = (linked: typeof NONE) =>
    pageReadings({ linked, summaries: NOTHING, dataMode: "synthetic" });
  expect(show(NONE)).toMatchObject({ synthetic: true, readings: demoReadings() });
  expect(show({ ...NONE, whoop: true })).toMatchObject({
    synthetic: false,
    readings: [],
  });
});
