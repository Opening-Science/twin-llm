import { beforeEach, describe, expect, test } from "bun:test";
import type { Observation } from "fhir/r4";

import { plainCipher } from "@/infrastructure/field-cipher";
import type { OuraSummary } from "@/infrastructure/oura-types";

import { fakeUnlinkDatabase } from "@/tests/support/fake-unlink-database";
import { fakeWearableStore } from "@/tests/support/fake-wearable-store";

import {
  disconnectOura,
  getLatestOuraSummary,
  getOuraHistoryBundle,
  OURA_OAUTH_SCOPES,
  OURA_SYNC_TYPES,
  saveOuraSnapshot,
  storeSyncedOuraTokens,
} from "./connection";

const USER_ID = "user-synthetic-1";

type FindFirstArgs = {
  where: { userId: string; user?: unknown };
  orderBy: Record<string, string>;
  select?: Record<string, boolean>;
};

const STORED_SUMMARY: OuraSummary = {
  window: { startDate: "2026-01-01", endDate: "2026-01-04" },
  metrics: [
    {
      key: "oura.sleep.score.2026-01-02",
      label: "Oura sleep score (2026-01-02)",
      value: 82,
    },
  ],
  narrative: "Oura wearable context for 2026-01-01 to 2026-01-04.",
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

const fakeDatabase = () => ({
  ouraSnapshot: {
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
});

beforeEach(() => {
  recorded.snapshotQueries.length = 0;
  recorded.snapshotRows.length = 0;
});

describe("Oura sync request", () => {
  test("fetches the eight collections and asks for the scopes they need", () => {
    expect(OURA_SYNC_TYPES).toEqual([
      "personal_info",
      "sleep",
      "daily_readiness",
      "daily_activity",
      "workout",
      "daily_spo2",
      "daily_stress",
      "vO2_max",
    ]);
    expect(OURA_OAUTH_SCOPES).toEqual(["email", "personal", "daily", "workout", "spo2"]);
  });
});

describe("getLatestOuraSummary", () => {
  test("reads only the summary column, never the FHIR bundle", async () => {
    const result = await getLatestOuraSummary(USER_ID, {
      database: fakeDatabase as never,
      cipher: async () => plainCipher,
    });

    expect(recorded.snapshotQueries).toEqual([
      {
        where: { userId: USER_ID, user: { ouraConnection: { isNot: null } } },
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

describe("disconnectOura", () => {
  test("deletes the connection, then its snapshots, in one transaction", async () => {
    const fake = fakeUnlinkDatabase(["ouraConnection", "ouraSnapshot"]);
    await disconnectOura(USER_ID, { database: fake.database as never });

    expect(fake.transactions).toEqual([
      [
        { table: "ouraConnection", where: { userId: USER_ID } },
        { table: "ouraSnapshot", where: { userId: USER_ID } },
      ],
    ]);
    expect(fake.outside).toEqual([]);
  });
});

describe("a Oura sync racing Unlink (PR #998 review)", () => {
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
    const store = fakeWearableStore("ouraConnection", "ouraSnapshot");
    // The sync starts: it has loaded the link and is fetching.
    const link = await store.link(USER_ID, "link-1");

    await disconnectOura(USER_ID, { database: store.database as never });

    // The sync finishes: refreshed tokens, then the snapshot.
    expect(
      await storeSyncedOuraTokens(
        link,
        { accessToken: "access-2", refreshToken: "refresh-2", expiresIn: 3600 },
        ports(store),
      ),
    ).toBe(false);
    expect(await saveOuraSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
    expect(store.connections()).toEqual([]);
    expect(store.snapshots()).toEqual([]);
  });

  test("a sync that finishes after Unlink and a new link leaves the new link alone", async () => {
    const store = fakeWearableStore("ouraConnection", "ouraSnapshot");
    const link = await store.link(USER_ID, "link-1");

    await disconnectOura(USER_ID, { database: store.database as never });
    await store.link(USER_ID, "link-2");

    expect(
      await storeSyncedOuraTokens(
        link,
        { accessToken: "access-2", refreshToken: "refresh-2", expiresIn: 3600 },
        ports(store),
      ),
    ).toBe(false);
    expect(await saveOuraSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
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
    const store = fakeWearableStore("ouraConnection", "ouraSnapshot");
    const link = await store.link(USER_ID, "link-1");

    expect(
      await storeSyncedOuraTokens(
        link,
        { accessToken: "access-2", refreshToken: "refresh-2", expiresIn: 3600 },
        ports(store),
      ),
    ).toBe(true);
    expect(await saveOuraSnapshot(link, SNAPSHOT, ports(store))).toBe(true);
    expect(store.connections()[0]?.accessTokenEnc).toBe("env:access-2");
    expect(store.connections()[0]?.lastSyncAt).toBeInstanceOf(Date);
    expect(store.snapshots()).toHaveLength(1);
    expect(store.snapshots()[0]?.userId).toBe(USER_ID);
  });
});

describe("getOuraHistoryBundle", () => {
  type FindManyArgs = Readonly<{
    where: Record<string, unknown>;
    orderBy: unknown;
    take: number;
    select: Record<string, boolean>;
  }>;

  const stepsSnapshot = (id: string, day: string, value: number) => ({
    id,
    userId: USER_ID,
    startDate: day,
    endDate: day,
    summary: JSON.stringify(STORED_SUMMARY),
    fhirBundle: JSON.stringify({
      resourceType: "Bundle",
      type: "collection",
      entry: [
        {
          resource: {
            resourceType: "Observation",
            status: "final",
            code: { coding: [{ system: "http://loinc.org", code: "55423-8" }] },
            effectiveDateTime: day,
            valueQuantity: { value },
          },
        },
      ],
    }),
    syncedAt: new Date(`${day}T20:00:00Z`),
  });

  test("reads every snapshot the range can need, only the columns it uses, and merges them", async () => {
    const queries: FindManyArgs[] = [];
    const rows = [
      stepsSnapshot("newer", "2026-01-03", 900),
      stepsSnapshot("older", "2026-01-02", 800),
    ];
    const database = () => ({
      ouraSnapshot: {
        findMany: async (args: FindManyArgs) => {
          queries.push(args);
          return rows.map((row) =>
            Object.fromEntries(
              Object.entries(row).filter(([field]) => args.select[field] === true),
            ),
          );
        },
      },
    });
    const merged = await getOuraHistoryBundle(
      USER_ID,
      { from: "2026-01-02", to: "2026-01-03" },
      {
        database: database as never,
        cipher: async () => plainCipher,
        today: () => "2026-01-05",
      },
    );
    expect(queries).toEqual([
      {
        where: {
          userId: USER_ID,
          user: { ouraConnection: { isNot: null } },
          startDate: { lte: "2026-01-04" },
          endDate: { gte: "2026-01-01" },
        },
        orderBy: [{ syncedAt: "desc" }, { id: "desc" }],
        take: 366,
        select: {
          id: true,
          syncedAt: true,
          startDate: true,
          endDate: true,
          fhirBundle: true,
        },
      },
    ]);
    expect(
      (merged?.entry ?? []).map(({ resource }) =>
        resource?.resourceType === "Observation"
          ? (resource as Observation).valueQuantity?.value
          : null,
      ),
    ).toEqual([800, 900]);
  });

  test("no stored snapshot reads as no bundle, without asking for keys", async () => {
    let asked = false;
    const merged = await getOuraHistoryBundle(
      USER_ID,
      { from: "2026-01-02", to: "2026-01-03" },
      {
        database: (() => ({ ouraSnapshot: { findMany: async () => [] } })) as never,
        cipher: async () => {
          asked = true;
          return plainCipher;
        },
        today: () => "2026-01-05",
      },
    );
    expect(merged).toBeNull();
    expect(asked).toBe(false);
  });
});
