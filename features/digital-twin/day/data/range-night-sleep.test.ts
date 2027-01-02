import { expect, test } from "bun:test";

import { mergeSnapshotBundles } from "@/features/wearables/snapshot-history";
import { buildGoogleHealthFhirBundle } from "@/infrastructure/open-twin-adapters/google-health";
import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";

import { type DayObservation } from "../charts/your-day-observations";
import { withMainSleep } from "./main-sleep";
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

type OuraSleep = Readonly<{ type?: string; hrv?: number }>;
const ouraSleep = (
  start: string,
  end: string,
  minutes: number,
  { type = "long_sleep", hrv }: OuraSleep = {},
) => ({
  id: `${type}-${start}`,
  type,
  day,
  bedtime_start: start,
  bedtime_end: end,
  total_sleep_duration: minutes * 60,
  average_hrv: hrv ?? null,
});
const oura = (...sleeps: readonly object[]) =>
  buildOuraFhirBundle(
    [{ type: "sleep", data: { data: sleeps } }] as unknown as Parameters<
      typeof buildOuraFhirBundle
    >[0],
    { types: ["sleep"], start_date: day, end_date: day },
    { subjectKey: "test-subject", timestamp: "2026-01-02T20:00:00Z" },
  );

test("what Oura calls a nap is never the night, however long", async () => {
  const bundle = oura(
    ouraSleep("2026-01-02T01:00:00Z", "2026-01-02T05:00:00Z", 220),
    ouraSleep("2026-01-02T13:00:00Z", "2026-01-02T18:00:00Z", 280, { type: "late_nap" }),
  );
  expect((await read({ oura: bundle }))["Sleep duration"]).toBe(220);
});

test("a nap never fills in a figure the night lacks", async () => {
  const night = ouraSleep("2026-01-01T23:00:00Z", "2026-01-02T06:30:00Z", 420);
  const nap = ouraSleep("2026-01-02T14:00:00Z", "2026-01-02T14:40:00Z", 35, {
    type: "late_nap",
    hrv: 88,
  });
  const HRV = "Average Heart Rate Variability During Sleep";
  expect((await read({ oura: oura(nap) }))[HRV]).toBe(88);
  const both = await read({ oura: oura(night, nap) });
  expect(both["Sleep duration"]).toBe(420);
  expect(both[HRV]).toBeUndefined();
});

/** Two syncs of the same days, the second a day newer, as the history merges them. */
const synced = (older: unknown, newer: unknown) =>
  mergeSnapshotBundles(
    [older, newer].map((bundle, index) => ({
      id: `sync-${index}`,
      syncedAt: new Date(Date.UTC(2026, 0, 3 + index)),
      startDate: "2026-01-01",
      endDate: day,
      bundle,
    })),
  );

type Version = readonly [start: string, end: string, minutes: number];

test("a corrected sleep replaces its old version, longer or shorter", async () => {
  // The correction moves the start over midnight, so the history keeps both.
  const before: Version = ["2026-01-01T23:50:00Z", "2026-01-02T07:00:00Z", 420];
  const after: Version = ["2026-01-02T00:10:00Z", "2026-01-02T07:00:00Z", 395];
  const inGoogle = ([from, to, minutes]: Version) =>
    google(googleSleep(from, to, minutes, 5));
  const inOura = (sleep: Version) => oura(ouraSleep(...sleep));
  const both = synced(inOura(before), inOura(after));
  expect(
    both?.entry?.filter(({ resource }) => resource?.resourceType === "Observation"),
  ).toHaveLength(2);
  const asleep = async (bundles: Parameters<typeof read>[0]) =>
    (await read(bundles))["Sleep duration"];
  expect(await asleep({ oura: both })).toBe(395);
  expect(await asleep({ oura: synced(inOura(after), inOura(before)) })).toBe(420);
  expect(await asleep({ google: synced(inGoogle(before), inGoogle(after)) })).toBe(395);
  expect(await asleep({ google: synced(inGoogle(after), inGoogle(before)) })).toBe(420);
});

test("an old version never decides which of two nights is longest", () => {
  const rowsOf = (id: string, start: string, end: string): DayObservation[] => {
    const sleep = { night: true, start: `2026-01-02T${start}:00Z` };
    return [{ ...reading, id, at: `2026-01-02T${end}:00Z`, sleep }];
  };
  const old = rowsOf("old", "00:00", "07:00");
  const other = rowsOf("other", "08:00", "14:30");
  const corrected = rowsOf("corrected", "01:00", "07:00");
  const kept = withMainSleep([...old, ...other, ...corrected, reading]);
  // 7 h was corrected to 6 h, so the 6 h 30 min is the longest; a reading from no sleep stays.
  expect(kept.map(({ id }) => id)).toEqual(["other", "daily"]);
});

const reading: DayObservation = {
  id: "daily",
  sourceId: "wearable:Oura",
  source: "Oura",
  provenance: "measured",
  codeSystem: null,
  code: null,
  label: "Temperature deviation",
  unit: "Cel",
  day,
  at: `${day}T00:00:00.000Z`,
  value: 0.3,
  timing: "day",
  interval_min: 0,
};
