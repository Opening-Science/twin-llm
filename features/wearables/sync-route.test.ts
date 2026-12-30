import { beforeEach, describe, expect, test } from "bun:test";

import type { Disclosure } from "@/infrastructure/disclosure-ledger";
import type { PersonalRead } from "@/infrastructure/personal-read-audit";

import {
  createWearableSyncHandler,
  datedMetricCount,
  type WearableSyncDeps,
  type WearableSyncProvider,
  type WearableSyncRequest,
} from "./sync-handler";

const USER_ID = "user-synthetic-1";
const SYNTHETIC_SECRET = "synthetic-secret-token-body";
const WINDOW = { startDate: "2026-01-01", endDate: "2026-01-04" };

const PROVIDERS: ReadonlyArray<
  Readonly<{
    provider: WearableSyncProvider;
    unconfigured: string;
    signIn: string;
    failed: string;
  }>
> = [
  {
    provider: "oura",
    unconfigured: "Oura is not configured.",
    signIn: "Sign in to sync Oura.",
    failed: "Could not sync Oura data. Reconnect and try again.",
  },
  {
    provider: "whoop",
    unconfigured: "WHOOP is not configured.",
    signIn: "Sign in to sync WHOOP.",
    failed: "Could not sync WHOOP data. Reconnect and try again.",
  },
  {
    provider: "google-health",
    unconfigured: "Google Health is not configured.",
    signIn: "Sign in to sync Google Health.",
    failed:
      "Could not sync Google Health. Confirm Fitbit is linked to the Google account and API access is enabled, then reconnect.",
  },
];

let logged: Array<readonly [string, string]> = [];
let syncCalls: Array<readonly [string, WearableSyncRequest]> = [];
let auditRows: PersonalRead[] = [];
let saves = 0;
let disclosures: Disclosure[] = [];

const deps = (provider: WearableSyncProvider): WearableSyncDeps => ({
  provider,
  isConfigured: () => true,
  resolveActorId: async () => "local",
  findAppUserId: async () => USER_ID,
  isConnected: async () => true,
  sync: async (userId, request) => {
    syncCalls.push([userId, request]);
    return {
      synced: { metrics: [{ key: "synthetic.metric", value: 1 }], window: WINDOW },
      save: async () => {
        saves += 1;
      },
    };
  },
  auditPersonalRead: async (read) => {
    auditRows.push(read);
  },
  recordDisclosure: async (disclosure) => {
    disclosures.push(disclosure);
    return { seq: 1n, auditSeq: 1n };
  },
  logError: (message, errorName) => {
    logged.push([message, errorName]);
  },
});

const failingSync =
  (error: unknown): WearableSyncDeps["sync"] =>
  async () => {
    throw error;
  };

const syncRequest = (body?: unknown) =>
  new Request("http://localhost:3000/api/oura/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  logged = [];
  syncCalls = [];
  auditRows = [];
  saves = 0;
});

describe("POST /api/{provider}/sync logging", () => {
  for (const { provider, failed } of PROVIDERS) {
    test(`${provider} logs the error name only and returns its 502 sentence`, async () => {
      const res = await createWearableSyncHandler({
        ...deps(provider),
        sync: failingSync(new Error(SYNTHETIC_SECRET)),
      })(syncRequest(WINDOW));
      const body: unknown = await res.json();

      expect(res.status).toBe(502);
      expect(body).toEqual({ error: failed });
      expect(logged).toEqual([[`[${provider}] sync failed`, "Error"]]);
      expect(JSON.stringify([logged, body])).not.toContain(SYNTHETIC_SECRET);
    });
  }

  test("an Error subclass logs its own name", async () => {
    await createWearableSyncHandler({
      ...deps("whoop"),
      sync: failingSync(new TypeError(SYNTHETIC_SECRET)),
    })(syncRequest(WINDOW));

    expect(logged).toEqual([["[whoop] sync failed", "TypeError"]]);
  });

  test("a thrown non-Error logs unknown", async () => {
    await createWearableSyncHandler({
      ...deps("google-health"),
      sync: failingSync({ message: SYNTHETIC_SECRET }),
    })(syncRequest(WINDOW));

    expect(logged).toEqual([["[google-health] sync failed", "unknown"]]);
  });
});

describe("POST /api/{provider}/sync", () => {
  test("passes the window and sandbox flag through and returns the metric count", async () => {
    const res = await createWearableSyncHandler(deps("oura"))(
      syncRequest({ ...WINDOW, sandbox: true }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      metricCount: 1,
      datedMetricCount: 0,
      window: WINDOW,
    });
    expect(syncCalls).toEqual([[USER_ID, { sandbox: true, ...WINDOW }]]);
    expect(logged).toEqual([]);
  });

  test("counts only the metrics that belong to a day", () => {
    expect(
      datedMetricCount([
        { key: "personal.age", value: 41 },
        { key: "sleep.score.long_sleep.2026-01-02", value: 80, date: "2026-01-02" },
        { key: "whoop.recovery.score.2026-01-03", value: 64, date: "2026-01-03" },
        { key: "broken", date: "" },
        null,
        "text",
      ]),
    ).toBe(2);
  });

  test("a sync writes one audit row with the metric count, no values", async () => {
    await createWearableSyncHandler(deps("google-health"))(syncRequest(WINDOW));

    expect(auditRows).toEqual([
      { actor: "local", purpose: "sync-google-health", rowCount: 1 },
    ]);
    expect(saves).toBe(1);
  });

  test("a failed sync writes no audit row", async () => {
    await createWearableSyncHandler({
      ...deps("oura"),
      sync: failingSync(new Error(SYNTHETIC_SECRET)),
    })(syncRequest(WINDOW));

    expect(auditRows).toEqual([]);
  });

  test("when the audit row cannot be written nothing is saved and the sync reports failed", async () => {
    const res = await createWearableSyncHandler({
      ...deps("whoop"),
      auditPersonalRead: async () => {
        throw new Error("audit down");
      },
    })(syncRequest(WINDOW));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "Could not sync WHOOP data. Reconnect and try again.",
    });
    expect(saves).toBe(0);
  });

  test("the request to the vendor is in the disclosure ledger (#140)", async () => {
    disclosures = [];
    await createWearableSyncHandler(deps("oura"))(
      syncRequest({ ...WINDOW, sandbox: true }),
    );
    expect(disclosures.map((row) => [row.kind, row.recipient, row.synthetic])).toEqual([
      ["vendor-sync", "Oura", true],
    ]);
  });

  test("with no account linked the ledger lists no sync and the vendor is never asked", async () => {
    disclosures = [];
    const res = await createWearableSyncHandler({
      ...deps("oura"),
      isConnected: async () => false,
    })(syncRequest(WINDOW));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "Could not sync Oura data. Reconnect and try again.",
    });
    expect(disclosures).toEqual([]);
    expect(syncCalls).toEqual([]);
    expect(auditRows).toEqual([]);
    expect(saves).toBe(0);
  });

  test("when the ledger cannot be written the vendor is never asked", async () => {
    const res = await createWearableSyncHandler({
      ...deps("google-health"),
      recordDisclosure: async () => {
        throw new Error("ledger down");
      },
    })(syncRequest(WINDOW));

    expect(res.status).toBe(502);
    expect(syncCalls).toEqual([]);
    expect(auditRows).toEqual([]);
    expect(saves).toBe(0);
  });

  test("an empty body syncs with no window, so the default applies", async () => {
    const res = await createWearableSyncHandler(deps("whoop"))(syncRequest());

    expect(res.status).toBe(200);
    expect(syncCalls).toEqual([
      [USER_ID, { sandbox: undefined, startDate: undefined, endDate: undefined }],
    ]);
  });

  test("a JSON body that is not an object syncs the default window", async () => {
    for (const body of [null, [WINDOW], "2026-01-01", 7]) {
      syncCalls = [];
      const res = await createWearableSyncHandler(deps("oura"))(syncRequest(body));
      expect(res.status).toBe(200);
      expect(syncCalls).toEqual([
        [USER_ID, { sandbox: undefined, startDate: undefined, endDate: undefined }],
      ]);
    }
  });

  test("only `sandbox: true` asks for the sandbox, so the ledger and the sync agree", async () => {
    disclosures = [];
    await createWearableSyncHandler(deps("oura"))(
      syncRequest({ ...WINDOW, sandbox: "false" }),
    );
    expect(syncCalls).toEqual([[USER_ID, { sandbox: undefined, ...WINDOW }]]);
    expect(disclosures.map((row) => row.synthetic)).toEqual([false]);
  });

  test("dates that are not text are left out, so the default applies", async () => {
    await createWearableSyncHandler(deps("whoop"))(
      syncRequest({ startDate: 20260101, endDate: { day: 4 } }),
    );
    expect(syncCalls).toEqual([
      [USER_ID, { sandbox: undefined, startDate: undefined, endDate: undefined }],
    ]);
  });

  for (const { provider, unconfigured, signIn } of PROVIDERS) {
    test(`${provider} unconfigured returns 503 and never syncs`, async () => {
      const res = await createWearableSyncHandler({
        ...deps(provider),
        isConfigured: () => false,
      })(syncRequest(WINDOW));

      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: unconfigured });
      expect(syncCalls).toEqual([]);
    });

    test(`${provider} signed out returns 401 and never syncs`, async () => {
      const res = await createWearableSyncHandler({
        ...deps(provider),
        resolveActorId: async () => null,
      })(syncRequest(WINDOW));

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: signIn });
      expect(syncCalls).toEqual([]);
    });
  }

  // #1101: a range the sync cannot cover used to sync the last 14 days and
  // still answer ok, so it looked as if the whole range had synced.
  for (const { provider } of PROVIDERS) {
    test(`${provider}: a 91-day range returns 400 naming the 90-day limit, and never syncs`, async () => {
      const before = disclosures.length;
      const res = await createWearableSyncHandler(deps(provider))(
        syncRequest({ startDate: "2026-01-01", endDate: "2026-04-01" }),
      );

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "A sync covers at most 90 days; this range is 91 days.",
      });
      expect(syncCalls).toEqual([]);
      expect(auditRows).toEqual([]);
      expect(disclosures.length).toBe(before);
    });
  }

  test("a 90-day range is synced as asked", async () => {
    const range = { startDate: "2026-01-01", endDate: "2026-03-31" };
    const res = await createWearableSyncHandler(deps("oura"))(syncRequest(range));
    expect(res.status).toBe(200);
    expect(syncCalls).toEqual([[USER_ID, { sandbox: undefined, ...range }]]);
  });

  for (const [why, body, error] of [
    [
      "a missing end date",
      { startDate: "2026-01-01" },
      "Give both a start and an end date, or neither for the last 14 days.",
    ],
    [
      "a day that does not exist",
      { startDate: "2026-02-30", endDate: "2026-03-02" },
      "Dates must be real days, written as YYYY-MM-DD.",
    ],
    [
      "a start after the end",
      { startDate: "2026-03-02", endDate: "2026-03-01" },
      "The start date is after the end date.",
    ],
  ] as const) {
    test(`${why} returns 400 with the reason, and never syncs`, async () => {
      const res = await createWearableSyncHandler(deps("whoop"))(syncRequest(body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
      expect(syncCalls).toEqual([]);
    });
  }

  test("a missing user row returns 400 and never syncs", async () => {
    const res = await createWearableSyncHandler({
      ...deps("oura"),
      findAppUserId: async () => null,
    })(syncRequest(WINDOW));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "User record missing." });
    expect(syncCalls).toEqual([]);
  });
});
