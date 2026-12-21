import { describe, expect, test } from "bun:test";
import type { Observation } from "fhir/r4";

import { buildWhoopFhirBundle, type WhoopHostPayload } from "./whoop";

/** Made-up WHOOP sleeps: a night, a nap and two that cannot give a period. */
const PAYLOAD: WhoopHostPayload = {
  recovery: [],
  cycles: [],
  sleep: [
    {
      id: "sleep-synthetic-night",
      start: "2026-11-01T22:40:00.000Z",
      end: "2026-11-02T06:10:00.000Z",
      timezone_offset: "+01:00",
      nap: false,
      score_state: "SCORED",
      score: {
        sleep_efficiency_percentage: 90,
        stage_summary: { total_in_bed_time_milli: 27_000_000 },
      },
    },
    {
      id: "sleep-synthetic-nap",
      start: "2026-11-02T13:00:00.000Z",
      end: "2026-11-02T13:40:00.000Z",
      nap: true,
    },
    { id: "sleep-synthetic-open", start: "2026-11-03T22:00:00.000Z" },
    {
      id: "sleep-synthetic-backwards",
      start: "2026-11-04T06:00:00.000Z",
      end: "2026-11-03T22:00:00.000Z",
    },
  ],
  workouts: [],
};

const META = { subjectKey: "synthetic-subject-a", timestamp: "2026-11-05T00:00:00Z" };

const observations = (payload: WhoopHostPayload): Observation[] =>
  (buildWhoopFhirBundle(payload, META).entry ?? []).flatMap(({ resource }) =>
    resource?.resourceType === "Observation" ? [resource as Observation] : [],
  );

const periods = (payload: WhoopHostPayload): Observation[] =>
  observations(payload).filter(({ code }) =>
    code.coding?.some((coding) => coding.code === "sleep-period"),
  );

describe("WHOOP sleep periods in the bundle", () => {
  test("each main sleep keeps when it began and ended", () => {
    const [night, ...rest] = periods(PAYLOAD);
    expect(rest).toEqual([]);
    expect(night?.effectivePeriod).toEqual({
      start: "2026-11-01T22:40:00.000Z",
      end: "2026-11-02T06:10:00.000Z",
    });
    expect(night?.subject?.reference).toBeDefined();
    expect(night?.dataAbsentReason?.coding?.[0]?.code).toBe("not-applicable");
  });

  test("naps, and sleeps without both times or ending first, are left out", () => {
    const ids = periods(PAYLOAD).map(({ identifier }) => identifier?.[0]?.value);
    expect(ids).toEqual(["sleep-synthetic-night-period"]);
  });

  test("the night's other observations stay as provider-whoop maps them", () => {
    const codes = observations(PAYLOAD).flatMap(({ code }) =>
      (code.coding ?? []).map((coding) => coding.code),
    );
    expect(codes).toContain("sleep-efficiency");
    expect(codes).toContain("sleep-period");
  });

  test("with no main sleep nothing is added", () => {
    expect(periods({ ...PAYLOAD, sleep: [] })).toEqual([]);
  });
});
