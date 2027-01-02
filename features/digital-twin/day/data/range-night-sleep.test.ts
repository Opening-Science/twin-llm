import { expect, test } from "bun:test";

import { buildGoogleHealthFhirBundle } from "@/infrastructure/open-twin-adapters/google-health";
import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";

import { readPersonalRange } from "./your-day-personal-range";

const day = "2026-01-02";

/** Each label's value for `day`, from synthetic bundles. */
const read = async (
  bundles: Readonly<{ google?: unknown; oura?: unknown }>,
  zone = "UTC",
): Promise<Record<string, number | null | undefined>> => {
  const { metrics } = await readPersonalRange(
    {
      readPersonalObservationPage: async () => [],
      getOuraHistoryBundle: async () => bundles.oura ?? null,
      getWhoopHistoryBundle: async () => null,
      getGoogleHealthHistoryBundle: async () => bundles.google ?? null,
      append: async () => undefined,
    },
    "actor",
    "user",
    [day],
    zone,
  );
  return Object.fromEntries(metrics.map(({ label, values }) => [label, values[0]]));
};

const googleSleep = (from: string, to: string, asleep: number, awake: number) => ({
  sleep: {
    interval: { startTime: from, endTime: to },
    summary: { minutesAsleep: String(asleep), minutesAwake: String(awake) },
  },
});
const google = (...dataPoints: readonly object[]) =>
  buildGoogleHealthFhirBundle([{ dataPoints: [...dataPoints] }], {
    subjectKey: "test-subject",
    timestamp: "2026-01-02T20:00:00Z",
  });
const NIGHT = googleSleep("2026-01-01T22:30:00Z", "2026-01-02T06:30:00Z", 450, 30);
const NAP = googleSleep("2026-01-02T14:00:00Z", "2026-01-02T14:35:00Z", 30, 5);

test("a nap after the night hides none of the night's figures, in any stored order", async () => {
  const night = { "Sleep duration": 450, "Minutes awake": 30 };
  expect(await read({ google: google(NIGHT, NAP) })).toEqual(night);
  expect(await read({ google: google(NAP, NIGHT) })).toEqual(night);
});

test("a day with only a nap still shows it", async () => {
  expect(await read({ google: google(NAP) })).toEqual({
    "Sleep duration": 30,
    "Minutes awake": 5,
  });
});

test("of two nights that end on one day the longer counts", async () => {
  const again = googleSleep("2026-01-02T07:00:00Z", "2026-01-02T08:30:00Z", 80, 10);
  expect((await read({ google: google(NIGHT, again) }))["Sleep duration"]).toBe(450);
});

test("a short night goes before a longer nap, by the wearer's own clock", async () => {
  // In Berlin: two hours from 04:00, then 2 h 30 from 13:00.
  const short = googleSleep("2026-01-02T03:00:00Z", "2026-01-02T05:00:00Z", 110, 10);
  const nap = googleSleep("2026-01-02T12:00:00Z", "2026-01-02T14:30:00Z", 140, 10);
  const bundle = google(short, nap);
  expect((await read({ google: bundle }, "Europe/Berlin"))["Sleep duration"]).toBe(110);
  // In Tokyo the same two start at 12:00 and 21:00, so the second is the night.
  expect((await read({ google: bundle }, "Asia/Tokyo"))["Sleep duration"]).toBe(140);
});

const ouraSleep = (type: string, start: string, end: string, minutes: number) => ({
  id: type,
  type,
  day,
  bedtime_start: start,
  bedtime_end: end,
  total_sleep_duration: minutes * 60,
});

test("what Oura calls a nap is never the night, however long", async () => {
  const oura = buildOuraFhirBundle(
    [
      {
        type: "sleep",
        data: {
          data: [
            ouraSleep("long_sleep", "2026-01-02T01:00:00Z", "2026-01-02T05:00:00Z", 220),
            ouraSleep("late_nap", "2026-01-02T13:00:00Z", "2026-01-02T18:00:00Z", 280),
          ],
        },
      },
    ] as unknown as Parameters<typeof buildOuraFhirBundle>[0],
    { types: ["sleep"], start_date: day, end_date: day },
    { subjectKey: "test-subject", timestamp: "2026-01-02T20:00:00Z" },
  );
  expect((await read({ oura }))["Sleep duration"]).toBe(220);
});
