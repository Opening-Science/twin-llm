import { describe, expect, test } from "bun:test";

import type { Disclosure } from "@/infrastructure/disclosure-ledger";

import {
  readWindowResult,
  syncWindowVia,
  walkHistory,
  type WalkDeps,
  type WalkStep,
} from "./full-history-walk";
import { historyFloor, historyWindows } from "./history-windows";
import { createWearableSyncHandler, type WearableSyncDeps } from "./sync-handler";
import type { SyncDateWindow } from "./sync-window";

/**
 * The walk run against the real sync route handler on fakes: a synthetic
 * vendor whose data starts on DATA_START, a ledger and an audit that only
 * write to arrays. No database, no vendor, no network.
 */

const TODAY = "2026-12-15";
const DATA_START = "2026-05-01";
const WINDOWS = historyWindows(historyFloor(TODAY) ?? TODAY, TODAY);

const span = (window: SyncDateWindow) => `${window.startDate}..${window.endDate}`;

type Rig = Readonly<{
  events: string[];
  disclosures: Disclosure[];
  deps: (overrides?: Partial<WearableSyncDeps>) => WearableSyncDeps;
}>;

/** A synthetic Oura: its age for any window, and a dated reading from DATA_START on. */
const rig = (dataStart = DATA_START): Rig => {
  const events: string[] = [];
  const disclosures: Disclosure[] = [];
  const deps = (overrides: Partial<WearableSyncDeps> = {}): WearableSyncDeps => ({
    provider: "oura",
    isConfigured: () => true,
    resolveActorId: async () => "local",
    findAppUserId: async () => "user-synthetic-1",
    isConnected: async () => true,
    sync: async (_userId, request) => {
      const window = {
        startDate: request.startDate ?? "",
        endDate: request.endDate ?? "",
      };
      events.push(`fetch ${span(window)}`);
      const dated =
        window.endDate >= dataStart
          ? [{ key: `sleep.score.${window.endDate}`, value: 80, date: window.endDate }]
          : [];
      return {
        synced: { metrics: [{ key: "personal.age", value: 41 }, ...dated], window },
        save: async () => {
          events.push("save");
        },
      };
    },
    auditPersonalRead: async () => {
      events.push("audit");
    },
    recordDisclosure: async (disclosure) => {
      events.push("ledger");
      disclosures.push(disclosure);
      return { seq: BigInt(disclosures.length), auditSeq: BigInt(disclosures.length) };
    },
    logError: () => {},
    ...overrides,
  });
  return { events, disclosures, deps };
};

const viaRoute = (deps: WearableSyncDeps) =>
  syncWindowVia((init) =>
    createWearableSyncHandler(deps)(new Request("http://localhost/api/oura/sync", init)),
  );

const oneWindow = (window: SyncDateWindow) => [
  "ledger",
  `fetch ${span(window)}`,
  "audit",
  "save",
];

const walkDeps = (
  syncWindow: WalkDeps["syncWindow"],
  overrides: Partial<WalkDeps> = {},
): WalkDeps => ({ windows: WINDOWS, syncWindow, stopped: () => false, ...overrides });

describe("walkHistory through the sync route", () => {
  test("the windows reach back five years in 21 windows", () => {
    expect(WINDOWS.length).toBe(21);
    expect(WINDOWS.slice(0, 4)).toEqual([
      { startDate: "2026-09-17", endDate: "2026-12-15" },
      { startDate: "2026-06-19", endDate: "2026-09-16" },
      { startDate: "2026-03-21", endDate: "2026-06-18" },
      { startDate: "2025-12-21", endDate: "2026-03-20" },
    ]);
  });

  test("stops at the first window with no dated metric, then re-syncs the newest", async () => {
    const { events, disclosures, deps } = rig();
    const seen: WalkStep[] = [];

    const result = await walkHistory(
      walkDeps(viaRoute(deps()), { onStep: (step) => seen.push(step) }),
    );

    expect(result).toEqual({
      steps: [
        { window: WINDOWS[0]!, state: "done" },
        { window: WINDOWS[1]!, state: "done" },
        { window: WINDOWS[2]!, state: "done" },
        { window: WINDOWS[3]!, state: "empty" },
      ],
      end: "empty",
      newest: "done",
    });
    expect(seen).toEqual([...result.steps]);
    expect(events).toEqual([
      ...oneWindow(WINDOWS[0]!),
      ...oneWindow(WINDOWS[1]!),
      ...oneWindow(WINDOWS[2]!),
      ...oneWindow(WINDOWS[3]!),
      ...oneWindow(WINDOWS[0]!),
    ]);
    expect(disclosures.length).toBe(5);
  });

  test("every window gets its own ledger row, written before it is sent", async () => {
    const { events, disclosures, deps } = rig("2000-01-01");

    const result = await walkHistory(walkDeps(viaRoute(deps())));

    expect(result.end).toBe("floor");
    expect(result.steps.map((step) => step.state)).toEqual(WINDOWS.map(() => "done"));
    expect(events).toEqual([...WINDOWS, WINDOWS[0]!].flatMap(oneWindow));
    expect(
      disclosures.map((row) => [row.kind, row.recipient, row.purpose, row.categories]),
    ).toEqual(
      [...WINDOWS, WINDOWS[0]!].map(() => [
        "vendor-sync",
        "Oura",
        "sync",
        ["access token", "date window"],
      ]),
    );
  });

  test("a window whose ledger row cannot be written is never sent, and the walk ends", async () => {
    const { events, deps } = rig("2000-01-01");
    const rows = { count: 0 };
    const base = deps();
    const handlerDeps = deps({
      recordDisclosure: async (disclosure) => {
        rows.count += 1;
        if (rows.count === 2) throw new Error("ledger down");
        return base.recordDisclosure(disclosure);
      },
    });

    const result = await walkHistory(walkDeps(viaRoute(handlerDeps)));

    expect(result).toEqual({
      steps: [
        { window: WINDOWS[0]!, state: "done" },
        { window: WINDOWS[1]!, state: "failed" },
      ],
      end: "failed",
      newest: null,
    });
    expect(events).toEqual(oneWindow(WINDOWS[0]!));
  });

  test("Stop lets the window on its way finish and sends nothing more", async () => {
    const { events, disclosures, deps } = rig("2000-01-01");
    const stop = { pressed: false };

    const result = await walkHistory(
      walkDeps(viaRoute(deps()), {
        stopped: () => stop.pressed,
        onStart: (window) => {
          if (window === WINDOWS[1]) stop.pressed = true;
        },
      }),
    );

    expect(result).toEqual({
      steps: [
        { window: WINDOWS[0]!, state: "done" },
        { window: WINDOWS[1]!, state: "done" },
      ],
      end: "stopped",
      newest: null,
    });
    expect(events).toEqual([...oneWindow(WINDOWS[0]!), ...oneWindow(WINDOWS[1]!)]);
    expect(disclosures.length).toBe(2);
  });

  test("Stop before the first window sends nothing", async () => {
    const { events, deps } = rig();

    const result = await walkHistory(walkDeps(viaRoute(deps()), { stopped: () => true }));

    expect(result).toEqual({ steps: [], end: "stopped", newest: null });
    expect(events).toEqual([]);
  });

  test("an empty newest window ends the walk with no re-sync", async () => {
    const { events, deps } = rig("2030-01-01");

    const result = await walkHistory(walkDeps(viaRoute(deps())));

    expect(result).toEqual({
      steps: [{ window: WINDOWS[0]!, state: "empty" }],
      end: "empty",
      newest: null,
    });
    expect(events).toEqual(oneWindow(WINDOWS[0]!));
  });

  test("a request that throws counts as a failed window", async () => {
    const result = await walkHistory(
      walkDeps(async () => {
        throw new TypeError("network down");
      }),
    );

    expect(result).toEqual({
      steps: [{ window: WINDOWS[0]!, state: "failed" }],
      end: "failed",
      newest: null,
    });
  });
});

describe("readWindowResult", () => {
  test("a 2xx with a dated count is stored; anything else failed", () => {
    expect(
      readWindowResult(true, { ok: true, metricCount: 3, datedMetricCount: 2 }),
    ).toEqual({ kind: "stored", dated: 2 });
    expect(readWindowResult(true, { datedMetricCount: 0 })).toEqual({
      kind: "stored",
      dated: 0,
    });
    expect(readWindowResult(false, { datedMetricCount: 2 })).toEqual({ kind: "failed" });
    expect(readWindowResult(true, { metricCount: 2 })).toEqual({ kind: "failed" });
    expect(readWindowResult(true, { datedMetricCount: -1 })).toEqual({ kind: "failed" });
    expect(readWindowResult(true, null)).toEqual({ kind: "failed" });
  });
});
