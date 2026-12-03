import { describe, expect, test } from "bun:test";

import { plainCipher } from "@/infrastructure/field-cipher";

import { fakeUnlinkDatabase } from "@/tests/support/fake-unlink-database";
import { fakeWearableStore } from "@/tests/support/fake-wearable-store";

import { disconnectWhoop, saveWhoopSnapshot, storeSyncedWhoopTokens } from "./connection";
import type { WhoopSummary } from "./summary";

const USER_ID = "user-synthetic-1";

const STORED_SUMMARY: WhoopSummary = {
  window: { startDate: "2026-01-01", endDate: "2026-01-04" },
  metrics: [],
  narrative: "Whoop wearable context for 2026-01-01 to 2026-01-04.",
};

const WHOOP_TOKENS: Parameters<typeof storeSyncedWhoopTokens>[1] = {
  access_token: "access-2",
  refresh_token: "refresh-2",
  expires_in: 3600,
  token_type: "bearer",
};

describe("disconnectWhoop", () => {
  test("deletes the connection, then its snapshots, in one transaction", async () => {
    const fake = fakeUnlinkDatabase(["whoopConnection", "whoopSnapshot"]);
    await disconnectWhoop(USER_ID, { database: fake.database as never });

    expect(fake.transactions).toEqual([
      [
        { table: "whoopConnection", where: { userId: USER_ID } },
        { table: "whoopSnapshot", where: { userId: USER_ID } },
      ],
    ]);
    expect(fake.outside).toEqual([]);
  });
});

describe("a Whoop sync racing Unlink (PR #998 review)", () => {
  const ports = (store: ReturnType<typeof fakeWearableStore>) => ({
    database: store.database as never,
    cipher: async () => plainCipher,
    encrypt: (plaintext: string) => `env:${plaintext}`,
  });
  const SNAPSHOT = {
    startDate: "2026-01-01",
    endDate: "2026-01-04",
    summary: STORED_SUMMARY,
    fhirBundle: undefined,
  };

  test("a sync that finishes after Unlink brings back no connection and no snapshot", async () => {
    const store = fakeWearableStore("whoopConnection", "whoopSnapshot");
    // The sync starts: it has loaded the link and is fetching.
    const link = await store.link(USER_ID, "link-1");

    await disconnectWhoop(USER_ID, { database: store.database as never });

    // The sync finishes: refreshed tokens, then the snapshot.
    expect(await storeSyncedWhoopTokens(link, WHOOP_TOKENS, ports(store))).toBe(false);
    expect(await saveWhoopSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
    expect(store.connections()).toEqual([]);
    expect(store.snapshots()).toEqual([]);
  });

  test("a sync that finishes after Unlink and a new link leaves the new link alone", async () => {
    const store = fakeWearableStore("whoopConnection", "whoopSnapshot");
    const link = await store.link(USER_ID, "link-1");

    await disconnectWhoop(USER_ID, { database: store.database as never });
    await store.link(USER_ID, "link-2");

    expect(await storeSyncedWhoopTokens(link, WHOOP_TOKENS, ports(store))).toBe(false);
    expect(await saveWhoopSnapshot(link, SNAPSHOT, ports(store))).toBe(false);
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
    const store = fakeWearableStore("whoopConnection", "whoopSnapshot");
    const link = await store.link(USER_ID, "link-1");

    expect(await storeSyncedWhoopTokens(link, WHOOP_TOKENS, ports(store))).toBe(true);
    expect(await saveWhoopSnapshot(link, SNAPSHOT, ports(store))).toBe(true);
    expect(store.connections()[0]?.accessTokenEnc).toBe("env:access-2");
    expect(store.connections()[0]?.lastSyncAt).toBeInstanceOf(Date);
    expect(store.snapshots()).toHaveLength(1);
    expect(store.snapshots()[0]?.userId).toBe(USER_ID);
  });
});
