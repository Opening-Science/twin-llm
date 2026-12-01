import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

import { fakeUnlinkDatabase } from "@/tests/support/fake-unlink-database";
import { moduleMocker } from "@/tests/support/mock-module";

import type { GoogleHealthSummary } from "@/infrastructure/google-health-types";

const USER_ID = "user-synthetic-1";

type FindFirstArgs = {
  where: { userId: string; user?: unknown };
  orderBy: Record<string, string>;
  select?: Record<string, boolean>;
};

const STORED_SUMMARY: GoogleHealthSummary = {
  window: { startDate: "2026-01-01", endDate: "2026-01-04" },
  metrics: [
    {
      key: "google-health.steps.2026-01-02",
      label: "Google Health steps (2026-01-02)",
      value: 8432,
    },
  ],
  narrative: "Google Health wearable context for 2026-01-01 to 2026-01-04.",
};

const STORED_SNAPSHOT: Record<string, unknown> = {
  id: "snapshot-synthetic-1",
  userId: USER_ID,
  startDate: "2026-01-01",
  endDate: "2026-01-04",
  // Text columns since #141; the plain cipher of a synthetic install reads them.
  summary: JSON.stringify(STORED_SUMMARY),
  fhirBundle: JSON.stringify({ resourceType: "Bundle", type: "collection", entry: [] }),
  syncedAt: new Date("2026-01-05T00:00:00Z"),
};

const recorded = {
  snapshotQueries: [] as FindFirstArgs[],
  snapshotRows: [] as Record<string, unknown>[],
};

const mockModuleForFile = moduleMocker({ mock, afterAll });
await mockModuleForFile("@/infrastructure/database", {
  database: () => ({
    googleHealthSnapshot: {
      findFirst: async (args: FindFirstArgs) => {
        recorded.snapshotQueries.push(args);
        const { select } = args;
        const row = select
          ? Object.fromEntries(
              Object.entries(STORED_SNAPSHOT).filter(([field]) => select[field] === true),
            )
          : { ...STORED_SNAPSHOT };
        recorded.snapshotRows.push(row);
        return row;
      },
    },
  }),
});

beforeEach(() => {
  recorded.snapshotQueries.length = 0;
  recorded.snapshotRows.length = 0;
});

describe("getLatestGoogleHealthSummary", () => {
  test("reads only the summary column, never the FHIR bundle", async () => {
    const { getLatestGoogleHealthSummary } = await import("./connection");

    const { plainCipher } = await import("@/infrastructure/field-cipher");
    const result = await getLatestGoogleHealthSummary(USER_ID, {
      cipher: async () => plainCipher,
    });

    expect(recorded.snapshotQueries).toEqual([
      {
        where: { userId: USER_ID, user: { googleHealthConnection: { isNot: null } } },
        orderBy: { syncedAt: "desc" },
        select: { id: true, summary: true },
      },
    ]);
    expect(recorded.snapshotRows.map((row) => Object.keys(row))).toEqual([
      ["id", "summary"],
    ]);
    expect(result).toEqual(STORED_SUMMARY);
    expect(Object.keys(result ?? {})).not.toContain("fhirBundle");
  });
});

describe("disconnectGoogleHealth", () => {
  test("deletes the synced snapshots and the connection in one transaction", async () => {
    const { disconnectGoogleHealth } = await import("./connection");
    const fake = fakeUnlinkDatabase(["googleHealthSnapshot", "googleHealthConnection"]);
    await disconnectGoogleHealth(USER_ID, { database: fake.database as never });

    expect(fake.transactions).toEqual([
      [
        { table: "googleHealthSnapshot", where: { userId: USER_ID } },
        { table: "googleHealthConnection", where: { userId: USER_ID } },
      ],
    ]);
    expect(fake.outside).toEqual([]);
  });
});
