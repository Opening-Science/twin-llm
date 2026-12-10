import { describe, expect, test } from "bun:test";

import type { PersonalRead } from "@/infrastructure/personal-read-audit";

import {
  createSubjectWhoopStatusHandler,
  createSubjectWhoopSummaryHandler,
  createSubjectWhoopUnlinkHandler,
  type SubjectWhoopDeps,
} from "./subject-handlers";
import type { WhoopSummary } from "./summary";

const USER_ID = "user-synthetic-1";
const SUBJECT_ID = "clsyntheticsubject01";
const SYNTHETIC_SECRET = "synthetic-secret-token-body";

const context = (subjectId = SUBJECT_ID) => ({ params: Promise.resolve({ subjectId }) });
const request = () => new Request("http://localhost:3000/api/x");

const base = (owned = true): SubjectWhoopDeps => ({
  resolveActorId: async () => "local",
  findAppUserId: async () => USER_ID,
  requireOtherSubject: async (userId, subjectId) => {
    if (!owned || userId !== USER_ID || subjectId !== SUBJECT_ID) {
      throw new Error("whoop-subject-not-found");
    }
  },
});

const SUMMARY = { metrics: [], window: {} } as unknown as WhoopSummary;

describe("subject Whoop routes", () => {
  test("status answers for the owner's own subject", async () => {
    const res = await createSubjectWhoopStatusHandler({
      ...base(),
      getStatus: async () => ({
        configured: true,
        connected: true,
        linkedAt: null,
        lastSyncAt: null,
      }),
    })(request(), context());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ connected: true });
  });

  test("a subject that is not the owner's, or is Self, is a 404 and nothing is read", async () => {
    let reads = 0;
    const res = await createSubjectWhoopSummaryHandler({
      ...base(false),
      getLatestSummary: async () => {
        reads += 1;
        return SUMMARY;
      },
      auditPersonalRead: async () => undefined,
      logError: () => undefined,
    })(request(), context());
    expect(res.status).toBe(404);
    expect(reads).toBe(0);
  });

  test("no actor is a 401", async () => {
    const res = await createSubjectWhoopUnlinkHandler({
      ...base(),
      resolveActorId: async () => null,
      disconnect: async () => undefined,
    })(request(), context());
    expect(res.status).toBe(401);
  });

  test("unlink removes only that subject's link", async () => {
    const removed: string[] = [];
    const res = await createSubjectWhoopUnlinkHandler({
      ...base(),
      disconnect: async (_userId, subjectId) => {
        removed.push(subjectId);
      },
    })(request(), context());
    expect(res.status).toBe(200);
    expect(removed).toEqual([SUBJECT_ID]);
  });

  test("the summary is audited first and sent as { whoop }", async () => {
    const audits: PersonalRead[] = [];
    const res = await createSubjectWhoopSummaryHandler({
      ...base(),
      getLatestSummary: async () => SUMMARY,
      auditPersonalRead: async (read) => {
        audits.push(read);
      },
      logError: () => undefined,
    })(request(), context());
    expect(await res.json()).toEqual({ whoop: { metrics: [], window: {} } });
    expect(audits).toEqual([
      { actor: "local", purpose: "subject-whoop-summary", rowCount: 1 },
    ]);
  });

  test("a failed audit sends nothing and logs the error name only", async () => {
    const logged: Array<readonly [string, string]> = [];
    const res = await createSubjectWhoopSummaryHandler({
      ...base(),
      getLatestSummary: async () => SUMMARY,
      auditPersonalRead: async () => {
        throw new TypeError(SYNTHETIC_SECRET);
      },
      logError: (message, name) => {
        logged.push([message, name]);
      },
    })(request(), context());
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("metrics");
    expect(logged).toEqual([["[whoop] subject summary failed", "TypeError"]]);
  });
});
