import { describe, expect, test } from "bun:test";

import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";
import { buildWhoopFhirBundle } from "@/infrastructure/open-twin-adapters/whoop";
import { type AppendInput } from "@/packages/audit/append";

import { readPersonalRecap, type PersonalRecapDeps } from "./recap-personal-reader";
import { recapDates } from "./recap-personal-history";

/** A made-up Oura night and day of steps, built the way a sync builds them. */
const ouraBundle = buildOuraFhirBundle(
  [
    {
      type: "sleep",
      data: {
        next_token: null,
        data: [
          {
            id: "sleep-synthetic-night",
            day: "2026-11-02",
            type: "long_sleep",
            bedtime_start: "2026-11-01T23:40:00+01:00",
            bedtime_end: "2026-11-02T07:10:00+01:00",
            total_sleep_duration: 26_460,
            average_hrv: 48,
            lowest_heart_rate: 51,
          },
        ],
      },
    },
    {
      type: "daily_activity",
      data: {
        next_token: null,
        data: [
          {
            id: "activity-synthetic-1",
            day: "2026-11-02",
            timestamp: "2026-11-02T00:00:00+01:00",
            steps: 8_000,
            contributors: {},
          },
        ],
      },
    },
  ],
  {
    types: ["sleep", "daily_activity"],
    start_date: "2026-11-02",
    end_date: "2026-11-02",
  },
  { subjectKey: "synthetic-subject-a", timestamp: "2026-11-03T00:00:00Z" },
);

/** A made-up WHOOP night, built the way a sync builds it. */
const whoopBundle = buildWhoopFhirBundle(
  {
    recovery: [],
    cycles: [],
    sleep: [
      {
        id: "sleep-synthetic-whoop",
        start: "2026-11-02T22:10:00.000Z",
        end: "2026-11-03T05:40:00.000Z",
        nap: false,
      },
    ],
    workouts: [],
  },
  { subjectKey: "synthetic-subject-a", timestamp: "2026-11-04T00:00:00Z" },
);

const ZONE = "Europe/Berlin";
const DATES = recapDates("2026-11-04", 5);

const fakeDeps = (overrides: Partial<PersonalRecapDeps> = {}) => {
  const audits: AppendInput[] = [];
  const windows: unknown[] = [];
  const deps: PersonalRecapDeps = {
    getOuraHistoryBundle: async (_user, window) => {
      windows.push(window);
      return ouraBundle;
    },
    getWhoopHistoryBundle: async () => null,
    getGoogleHealthHistoryBundle: async () => null,
    getSubjectWhoopHistoryBundle: async () => null,
    append: async (input) => {
      audits.push(input);
    },
    ...overrides,
  };
  return { deps, audits, windows };
};

describe("readPersonalRecap", () => {
  test("reads the stored history over the whole span, one row per date", async () => {
    const { deps, windows } = fakeDeps();
    const rows = await readPersonalRecap(deps, "actor-a", "user-a", DATES, ZONE);
    expect(windows).toEqual([{ from: DATES[0], to: DATES.at(-1) }]);
    expect(rows.map((row) => row.day.date)).toEqual(DATES);
    const night = rows.find((row) => row.day.date === "2026-11-02");
    expect(night?.day.steps).toBe(8_000);
    expect(night?.day.sleepMinutes).toBe(441);
    expect(night?.day.bedtime).not.toBeNull();
    expect(night?.sources.rhythm).toBe("Oura");
  });

  test("WHOOP alone gives bedtimes, for the owner and for a subject", async () => {
    const { deps } = fakeDeps({
      getOuraHistoryBundle: async () => null,
      getWhoopHistoryBundle: async () => whoopBundle,
      getSubjectWhoopHistoryBundle: async () => whoopBundle,
    });
    for (const subjectId of [undefined, "subject-a"]) {
      const rows = await readPersonalRecap(
        deps,
        "actor-a",
        "user-a",
        DATES,
        ZONE,
        subjectId,
      );
      const night = rows.find((row) => row.day.date === "2026-11-03");
      // 23:10 and 06:40 in Berlin: 310 minutes after 18:00, 400 after midnight.
      expect(night?.day).toMatchObject({ bedtime: 310, wake: 400 });
      expect(night?.sources.rhythm).toBe("WHOOP");
    }
  });

  test("WHOOP workouts give a subject's active minutes", async () => {
    const bundle = buildWhoopFhirBundle(
      {
        recovery: [],
        cycles: [],
        sleep: [],
        workouts: [
          {
            id: "workout-synthetic",
            start: "2026-11-02T17:00:00.000Z",
            end: "2026-11-02T17:40:00.000Z",
            sport_name: "cycling",
            score_state: "SCORED",
            score: { strain: 9 },
          },
        ],
      },
      { subjectKey: "synthetic-subject-a", timestamp: "2026-11-04T00:00:00Z" },
    );
    const { deps } = fakeDeps({ getSubjectWhoopHistoryBundle: async () => bundle });
    const rows = await readPersonalRecap(
      deps,
      "actor-a",
      "user-a",
      DATES,
      ZONE,
      "subject-a",
    );
    const day = rows.find((row) => row.day.date === "2026-11-02");
    expect(day?.day.activeMinutes).toBe(40);
    expect(day?.sources.activity).toBe("WHOOP");
    expect(day?.workouts).toEqual([
      { device: "WHOOP", day: "2026-11-02", minutes: 40, sport: "cycling", km: null },
    ]);
  });

  test("a day with nothing stays a row of nulls", async () => {
    const { deps } = fakeDeps();
    const rows = await readPersonalRecap(deps, "actor-a", "user-a", DATES, ZONE);
    const empty = rows.find((row) => row.day.date === "2026-11-04");
    expect(empty?.day.steps).toBeNull();
    expect(empty?.day.sleepMinutes).toBeNull();
  });

  test("audits the read with its row count", async () => {
    const { deps, audits } = fakeDeps();
    await readPersonalRecap(deps, "actor-a", "user-a", DATES, ZONE);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.tool).toBe("personal.read.twin-recap");
    expect(audits[0]?.actor).toBe("actor-a");
    expect(audits[0]?.rowCount).toBeGreaterThan(0);
  });

  test("still audits when a read fails partway", async () => {
    const { deps, audits } = fakeDeps({
      getWhoopHistoryBundle: async () => {
        throw new Error("synthetic failure");
      },
    });
    await expect(
      readPersonalRecap(deps, "actor-a", "user-a", DATES, ZONE),
    ).rejects.toThrow("synthetic failure");
    expect(audits).toHaveLength(1);
  });

  test("a scan subject reads only that subject's linked WHOOP", async () => {
    const asked: string[] = [];
    const { deps } = fakeDeps({
      getOuraHistoryBundle: async () => {
        asked.push("oura");
        return ouraBundle;
      },
      getSubjectWhoopHistoryBundle: async (_user, subjectId) => {
        asked.push(`subject:${subjectId}`);
        return null;
      },
    });
    const rows = await readPersonalRecap(
      deps,
      "actor-a",
      "user-a",
      DATES,
      ZONE,
      "synthetic-subject-b",
    );
    expect(asked).toEqual(["subject:synthetic-subject-b"]);
    expect(rows.every((row) => row.day.steps === null)).toBe(true);
  });

  test("no dates reads nothing", async () => {
    const { deps, audits } = fakeDeps();
    expect(await readPersonalRecap(deps, "actor-a", "user-a", [], ZONE)).toEqual([]);
    expect(audits).toHaveLength(0);
  });
});
