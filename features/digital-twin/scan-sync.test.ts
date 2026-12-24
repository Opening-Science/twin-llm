import { describe, expect, test } from "bun:test";

import { MAX_GLB_MB } from "@/packages/vitronic/glb-limit";

import {
  SCAN_SYNC_FAILED,
  scanAutoSyncFailedText,
  scanModelSkippedText,
  scanSyncFailedText,
} from "./body-twin-copy";
import {
  autoSyncStoppedByScanner,
  clearedBySync,
  modelRetryHelps,
  modelSkipped,
  syncFailureFor,
  syncModelFor,
  syncRetryHelps,
  syncScan,
  type SyncFailure,
} from "./scan-sync";

const reply =
  (status: number, body: unknown = {}) =>
  async () =>
    new Response(JSON.stringify(body), { status });

describe("syncScan: a sync that fails says why", () => {
  test("posts the chosen scan to the subject's sync route", async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const result = await syncScan("s1", 42, async (url, init) => {
      calls.push([String(url), init]);
      return new Response(JSON.stringify({ ok: true, model: "saved" }), { status: 200 });
    });
    expect(result).toEqual({ ok: true, model: "saved" });
    expect(calls[0]?.[0]).toBe("/api/vitronic/subjects/s1/sync");
    expect(calls[0]?.[1]?.method).toBe("POST");
    expect(calls[0]?.[1]?.body).toBe(JSON.stringify({ viatarId: 42 }));
  });

  test("a sync that saved the measurements says what became of the model", async () => {
    for (const model of <const>[
      "too-large",
      "failed",
      "too-large-kept",
      "failed-kept",
      "none",
    ]) {
      expect(await syncScan("s1", 42, reply(200, { ok: true, model }))).toEqual({
        ok: true,
        model,
      });
    }
    expect(await syncScan("s1", 42, reply(200, { ok: true, model: "odd" }))).toEqual({
      ok: true,
      model: "saved",
    });
  });

  test("the route's reason code decides, not the status", async () => {
    const cases: Array<[number, string, SyncFailure]> = [
      [502, "token", "token"],
      [502, "certificate", "certificate"],
      [409, "not-connected", "not-connected"],
      [404, "not-found", "not-found"],
      [504, "unreachable", "unreachable"],
      [502, "scanner", "scanner"],
      [500, "server", "server"],
      [409, "scan-key", "scan-key"],
      [500, "odd", "other"],
    ];
    for (const [status, reason, expected] of cases) {
      expect(await syncScan("s1", 42, reply(status, { reason }))).toEqual({
        ok: false,
        reason: expected,
      });
    }
  });

  test("a locked vault or an answer without a code", async () => {
    expect(await syncScan("s1", 42, reply(423))).toEqual({ ok: false, reason: "locked" });
    for (const status of [400, 401, 413, 500, 502, 503]) {
      expect(await syncScan("s1", 42, reply(status))).toEqual({
        ok: false,
        reason: "other",
      });
    }
    const notJson = async () => new Response("<html>", { status: 502 });
    expect(await syncScan("s1", 42, notJson)).toEqual({ ok: false, reason: "other" });
  });

  test("a network error is a failure, not a silent nothing", async () => {
    const down = async (): Promise<Response> => {
      throw new TypeError("Failed to fetch");
    };
    expect(await syncScan("s1", 42, down)).toEqual({ ok: false, reason: "offline" });
  });
});

describe("what the page says", () => {
  test("each reason names its own cause; a fault on this side blames nobody", () => {
    expect(scanSyncFailedText("locked")).toContain("locked");
    expect(scanSyncFailedText("token")).toContain("access token");
    expect(scanSyncFailedText("certificate")).toContain("certificate");
    expect(scanSyncFailedText("not-connected")).toContain("not connected");
    expect(scanSyncFailedText("not-found")).toContain("no longer lists");
    expect(scanSyncFailedText("unreachable")).toContain("could not be reached");
    expect(scanSyncFailedText("scanner")).toContain("scanner");
    expect(scanSyncFailedText("offline")).toContain("connection");
    expect(scanSyncFailedText("scan-key")).toContain("scan key");
    expect(scanSyncFailedText("server")).toBe(SCAN_SYNC_FAILED);
    expect(scanSyncFailedText("other")).toBe(SCAN_SYNC_FAILED);
  });

  test("Try again only where a retry can help", () => {
    for (const reason of [
      "locked",
      "token",
      "certificate",
      "not-connected",
      "not-found",
      "scan-key",
      "other",
    ] as const)
      expect(syncRetryHelps(reason)).toBe(false);
    for (const reason of ["unreachable", "scanner", "offline", "server"] as const)
      expect(syncRetryHelps(reason)).toBe(true);
  });

  test("a skipped model names the limit, and says when the earlier model is kept", () => {
    expect(scanModelSkippedText("too-large", MAX_GLB_MB)).toBe(
      "Measurements saved. This scan's 3D model is over the 100 MB limit, so it was left out.",
    );
    expect(scanModelSkippedText("too-large-kept", MAX_GLB_MB)).toBe(
      "Measurements saved. This scan's 3D model is over the 100 MB limit. The earlier 3D model is kept.",
    );
    expect(scanModelSkippedText("failed", MAX_GLB_MB)).toBe(
      "Measurements saved. The 3D model could not be downloaded.",
    );
    expect(scanModelSkippedText("failed-kept", MAX_GLB_MB)).toBe(
      "Measurements saved. The 3D model could not be downloaded. The earlier 3D model is kept.",
    );
    expect(modelSkipped("saved")).toBe(false);
    expect(modelSkipped("none")).toBe(false);
    expect(modelRetryHelps("failed-kept")).toBe(true);
    expect(modelRetryHelps("too-large")).toBe(false);
  });

  test("the automatic sync's line names its cause but no single scan", () => {
    expect(scanAutoSyncFailedText("token")).toBe(
      "Could not fetch the new scans. The scanner did not accept the access token. Check BodyLoop in Connectors.",
    );
    expect(scanAutoSyncFailedText("not-found")).toBe("Could not fetch the new scans.");
    expect(scanAutoSyncFailedText("server")).toBe("Could not fetch the new scans.");
    for (const reason of ["token", "certificate", "scan-key", "locked"] as const)
      expect(scanAutoSyncFailedText(reason)).not.toContain("this scan");
  });

  test("the automatic sync blames the scanner only when it is the scanner", () => {
    expect(autoSyncStoppedByScanner("unreachable")).toBe(true);
    expect(autoSyncStoppedByScanner("token")).toBe(false);
    expect(autoSyncStoppedByScanner("certificate")).toBe(false);
    expect(autoSyncStoppedByScanner("other")).toBe(false);
  });
});

describe("a failure stays with its person and scan", () => {
  const failure = { subjectId: "s1", viatarId: 42, reason: "scanner" as const };

  test("shown while the same person and scan are on screen", () => {
    expect(syncFailureFor(failure, "s1", 42)).toBe("scanner");
    expect(
      syncModelFor({ subjectId: "s1", viatarId: 42, model: "failed" }, "s1", 42),
    ).toBe("failed");
  });

  test("hidden after switching to another scan or person, even if it arrived late", () => {
    expect(syncFailureFor(failure, "s1", 43)).toBeNull();
    expect(syncFailureFor(failure, "s2", 42)).toBeNull();
    expect(syncFailureFor(null, "s1", 42)).toBeNull();
  });

  test("cleared once the automatic sync has fetched that scan, and only that one", () => {
    expect(clearedBySync(failure, "s1", [41, 42])).toBeNull();
    expect(clearedBySync(failure, "s1", [41])).toBe(failure);
    expect(clearedBySync(failure, "s2", [42])).toBe(failure);
    expect(clearedBySync(null, "s1", [42])).toBeNull();
  });
});
