import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

import { fakeUnlinkDatabase } from "@/tests/support/fake-unlink-database";
import { fakeWearableStore } from "@/tests/support/fake-wearable-store";
import { moduleMocker } from "@/tests/support/mock-module";

import { plainCipher } from "@/infrastructure/field-cipher";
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
  test("deletes the connection, then its snapshots, in one transaction", async () => {
    const { disconnectGoogleHealth } = await import("./connection");
    const fake = fakeUnlinkDatabase(["googleHealthConnection", "googleHealthSnapshot"]);
    await disconnectGoogleHealth(USER_ID, { database: fake.database as never });

    expect(fake.transactions).toEqual([
      [
        { table: "googleHealthConnection", where: { userId: USER_ID } },
        { table: "googleHealthSnapshot", where: { userId: USER_ID } },
      ],
    ]);
    expect(fake.outside).toEqual([]);
  });
});

describe("a GoogleHealth sync racing Unlink (PR #998 review)", () => {
  const ports = (store: ReturnType<typeof fakeWearableStore>) => ({
    database: store.database as never,
    cipher: async () => plainCipher,
    encrypt: (plaintext: string) => `env:${plaintext}`,
  });
  const SNAPSHOT = {
    startDate: "2026-01-01",
    endDate: "2026-01-04",
    summary: STORED_SUMMARY,
    fhirBundle: null,
  };

  test("a sync that finishes after Unlink brings back no connection and no snapshot", async () => {
    const {
      disconnectGoogleHealth,
      saveGoogleHealthSnapshot,
      storeSyncedGoogleHealthTokens,
    } = await import("./connection");
    const store = fakeWearableStore("googleHealthConnection", "googleHealthSnapshot");
    // The sync starts: it has loaded the link and is fetching.
    const link = await store.link(USER_ID, "link-1");

    await disconnectGoogleHealth(USER_ID, { database: store.database as never });

    // The sync finishes: refreshed tokens, then the snapshot.
    expect(
      await storeSyncedGoogleHealthTokens(
        link,
        {
          access_token: "access-2",
          refresh_token: "refresh-2",
          expiry_date: 1_900_000_000_000,
        },
        ports(store),
      ),
    ).toBe(false);
    expect(await saveGoogleHealthSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
    expect(store.connections()).toEqual([]);
    expect(store.snapshots()).toEqual([]);
  });

  test("a sync that finishes after Unlink and a new link leaves the new link alone", async () => {
    const {
      disconnectGoogleHealth,
      saveGoogleHealthSnapshot,
      storeSyncedGoogleHealthTokens,
    } = await import("./connection");
    const store = fakeWearableStore("googleHealthConnection", "googleHealthSnapshot");
    const link = await store.link(USER_ID, "link-1");

    await disconnectGoogleHealth(USER_ID, { database: store.database as never });
    await store.link(USER_ID, "link-2");

    expect(
      await storeSyncedGoogleHealthTokens(
        link,
        {
          access_token: "access-2",
          refresh_token: "refresh-2",
          expiry_date: 1_900_000_000_000,
        },
        ports(store),
      ),
    ).toBe(false);
    expect(await saveGoogleHealthSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
    expect(store.connections()).toEqual([
      {
        id: "link-2",
        userId: USER_ID,
        accessTokenEnc: "sealed-link-2",
        lastSyncAt: null,
      },
    ]);
    expect(store.snapshots()).toEqual([]);
  });

  test("a sync on a link that is still there stores its tokens and snapshot", async () => {
    const { saveGoogleHealthSnapshot, storeSyncedGoogleHealthTokens } =
      await import("./connection");
    const store = fakeWearableStore("googleHealthConnection", "googleHealthSnapshot");
    const link = await store.link(USER_ID, "link-1");

    expect(
      await storeSyncedGoogleHealthTokens(
        link,
        {
          access_token: "access-2",
          refresh_token: "refresh-2",
          expiry_date: 1_900_000_000_000,
        },
        ports(store),
      ),
    ).toBe(true);
    expect(await saveGoogleHealthSnapshot(link, SNAPSHOT, ports(store))).toBe(true);
    expect(store.connections()[0]?.accessTokenEnc).toBe("env:access-2");
    expect(store.connections()[0]?.lastSyncAt).toBeInstanceOf(Date);
    expect(store.snapshots()).toHaveLength(1);
    expect(store.snapshots()[0]?.userId).toBe(USER_ID);
  });
});
