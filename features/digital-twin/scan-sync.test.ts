import { describe, expect, test } from "bun:test";

import { SCAN_SYNC_FAILED, scanSyncFailedText } from "./body-twin-copy";
import { syncFailureFor, syncRetryHelps, syncScan } from "./scan-sync";

const reply = (status: number) => async () => new Response("{}", { status });

describe("syncScan: a sync that fails says why", () => {
  test("posts the chosen scan to the subject's sync route", async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const result = await syncScan("s1", 42, async (url, init) => {
      calls.push([String(url), init]);
      return new Response("{}", { status: 200 });
    });
    expect(result).toEqual({ ok: true });
    expect(calls[0]?.[0]).toBe("/api/vitronic/subjects/s1/sync");
    expect(calls[0]?.[1]?.method).toBe("POST");
    expect(calls[0]?.[1]?.body).toBe(JSON.stringify({ viatarId: 42 }));
  });

  test("each answer of the route gets its reason", async () => {
    expect(await syncScan("s1", 42, reply(423))).toEqual({ ok: false, reason: "locked" });
    expect(await syncScan("s1", 42, reply(413))).toEqual({
      ok: false,
      reason: "too-large",
    });
    expect(await syncScan("s1", 42, reply(502))).toEqual({
      ok: false,
      reason: "scanner",
    });
    for (const status of [400, 401, 404, 409, 500, 503]) {
      expect(await syncScan("s1", 42, reply(status))).toEqual({
        ok: false,
        reason: "other",
      });
    }
  });

  test("a network error is a failure, not a silent nothing", async () => {
    const down = async (): Promise<Response> => {
      throw new TypeError("Failed to fetch");
    };
    expect(await syncScan("s1", 42, down)).toEqual({ ok: false, reason: "offline" });
  });
});

describe("what the page says", () => {
  test("each reason names its own cause; any other names none", () => {
    expect(scanSyncFailedText("locked")).toContain("locked");
    expect(scanSyncFailedText("too-large")).toBe("This scan is too large to sync.");
    expect(scanSyncFailedText("scanner")).toContain("scanner");
    expect(scanSyncFailedText("offline")).toContain("connection");
    expect(scanSyncFailedText("other")).toBe(SCAN_SYNC_FAILED);
  });

  test("Try again only where a retry can help", () => {
    expect(syncRetryHelps("too-large")).toBe(false);
    expect(syncRetryHelps("locked")).toBe(false);
    expect(syncRetryHelps("scanner")).toBe(true);
    expect(syncRetryHelps("offline")).toBe(true);
    expect(syncRetryHelps("other")).toBe(true);
  });
});

describe("a failure stays with its person and scan", () => {
  const failure = { subjectId: "s1", viatarId: 42, reason: "scanner" as const };

  test("shown while the same person and scan are on screen", () => {
    expect(syncFailureFor(failure, "s1", 42)).toBe("scanner");
  });

  test("hidden after switching to another scan or person, even if it arrived late", () => {
    expect(syncFailureFor(failure, "s1", 43)).toBeNull();
    expect(syncFailureFor(failure, "s2", 42)).toBeNull();
    expect(syncFailureFor(null, "s1", 42)).toBeNull();
  });
});
