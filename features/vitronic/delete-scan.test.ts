import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";
import {
  markRemovedScans,
  mergeStoredScanRefs,
  scanRefsForViatars,
} from "@/packages/vitronic/viatars";

import {
  deleteScan,
  type ScanDeleteRefusal,
  type ScanDeleteResult,
  type ScanDeleteStore,
  type StoredScan,
} from "./delete-scan";
import { createScanDeleteHandler } from "./delete-scan-handler";

const OWNER = "user-synthetic-1";
const SHA = "a".repeat(64);
const REQUEST = {
  userId: OWNER,
  actor: "actor-synthetic",
  subjectId: "sub-synthetic",
  viatarId: 22,
};
const SCAN: StoredScan = {
  id: "snap-synthetic",
  subjectId: "sub-synthetic",
  viatarId: 22,
  glbSha256: SHA,
};

/** A store that writes down each step, in order, and undoes nothing by itself. */
const store = (
  answers: Partial<{
    scan: StoredScan | null;
    used: boolean;
    removed: boolean;
    row: boolean;
    log: Error;
    commit: Error;
  }> = {},
) => {
  const steps: string[] = [];
  const entries: AppendInput[] = [];
  const fake: ScanDeleteStore = {
    transaction: async (_request, work) => {
      try {
        const result = await work({
          find: async () => (answers.scan === undefined ? SCAN : answers.scan),
          removeRow: async (scan) => {
            steps.push(`row ${scan.id}`);
            return answers.row ?? true;
          },
          log: async (entry) => {
            if (answers.log) throw answers.log;
            steps.push("log");
            entries.push(entry);
          },
          modelUsed: async () => {
            steps.push("used?");
            return answers.used ?? false;
          },
        });
        if (answers.commit) throw answers.commit;
        steps.push("commit");
        return result;
      } catch (error) {
        steps.push("undone");
        throw error;
      }
    },
    removeModel: async (_userId, sha) => {
      steps.push(`file ${sha.slice(0, 1)}`);
      return answers.removed ?? true;
    },
  };
  return { fake, steps, entries };
};

describe("deleteScan", () => {
  test("the file goes last, inside the transaction and after the log entry", async () => {
    const { fake, steps, entries } = store();
    expect(await deleteScan(fake, REQUEST)).toEqual({ ok: true, model: "deleted" });
    expect(steps).toEqual(["row snap-synthetic", "log", "used?", "file a", "commit"]);
    // The entry names the scan and says nothing measured, nor the file's fingerprint.
    expect(entries).toEqual([
      {
        actor: "actor-synthetic",
        sessionId: OWNER,
        subjectRef: "sub-synthetic",
        tool: "vitronic.scan.delete",
        args: { subjectId: "sub-synthetic", viatarId: 22 },
        result: { hadModel: true },
        rowCount: 1,
      },
    ]);
  });

  test("a file that stays undoes the row and the log entry", async () => {
    const { fake, steps } = store({ removed: false });
    expect(await deleteScan(fake, REQUEST)).toEqual({ ok: false, reason: "model-left" });
    expect(steps.at(-1)).toBe("undone");
  });

  test("a database failure after the file went is told apart from one before it", async () => {
    const after = store({ commit: new Error("connection lost") });
    expect(await deleteScan(after.fake, REQUEST)).toEqual({
      ok: false,
      reason: "model-only",
    });
    const before = store({ log: new Error("log refused") });
    await expect(deleteScan(before.fake, REQUEST)).rejects.toThrow("log refused");
    expect(before.steps).toEqual(["row snap-synthetic", "undone"]);
  });

  test("shared, no model, not stored, and changed meanwhile", async () => {
    const shared = store({ used: true });
    expect(await deleteScan(shared.fake, REQUEST)).toEqual({ ok: true, model: "shared" });
    expect(shared.steps).not.toContain("file a");
    const plain = store({ scan: { ...SCAN, glbSha256: null } });
    expect(await deleteScan(plain.fake, REQUEST)).toEqual({ ok: true, model: "none" });
    expect(plain.steps).toEqual(["row snap-synthetic", "log", "commit"]);
    const missing = store({ scan: null });
    expect(await deleteScan(missing.fake, REQUEST)).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(missing.steps).toEqual(["undone"]);
    const changed = store({ row: false });
    expect(await deleteScan(changed.fake, REQUEST)).toEqual({
      ok: false,
      reason: "changed",
    });
    expect(changed.steps).toEqual(["row snap-synthetic", "undone"]);
  });
});

describe("DELETE /api/vitronic/subjects/:id/scans/:viatarId", () => {
  const call = async (
    result: ScanDeleteResult | Error,
    opts: { actor?: string | null; viatarId?: string } = {},
  ) => {
    const asked: unknown[] = [];
    const response = await createScanDeleteHandler({
      resolveActorId: async () => (opts.actor === undefined ? "actor" : opts.actor),
      findAppUserId: async () => OWNER,
      deleteScan: async (request) => {
        asked.push(request);
        if (result instanceof Error) throw result;
        return result;
      },
    })(new Request("http://local/", { method: "DELETE" }), {
      params: Promise.resolve({
        subjectId: "sub-synthetic",
        viatarId: opts.viatarId ?? "22",
      }),
    });
    return { status: response.status, body: await response.json(), asked };
  };

  test("deletes the signed-in person's scan and says what became of the model", async () => {
    const { status, body, asked } = await call({ ok: true, model: "deleted" });
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, model: "deleted" });
    expect(asked).toEqual([
      { userId: OWNER, actor: "actor", subjectId: "sub-synthetic", viatarId: 22 },
    ]);
  });

  test("refusals carry a reason the page can explain", async () => {
    const refused = async (reason: ScanDeleteRefusal) => {
      const { status, body } = await call({ ok: false, reason });
      return [status, body.reason];
    };
    expect(await refused("not-found")).toEqual([404, "not-found"]);
    expect(await refused("model-left")).toEqual([500, "model-left"]);
    expect(await refused("changed")).toEqual([409, "changed"]);
    expect(await refused("model-only")).toEqual([500, "model-only"]);
  });

  test("signed out, or no scan number: nothing is asked of the store", async () => {
    const signedOut = await call({ ok: true, model: "none" }, { actor: null });
    expect([signedOut.status, signedOut.asked]).toEqual([401, []]);
    for (const viatarId of ["", "x", "-1", "2.5", "99999999999", "3000000000"]) {
      const { status, asked } = await call({ ok: true, model: "none" }, { viatarId });
      expect([status, asked]).toEqual([404, []]);
    }
  });

  test("a failure answers without the error's own words", async () => {
    const { status, body } = await call(new Error("secret path"));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("secret");
  });
});

describe("a deleted scan the scanner still lists", () => {
  const listed = [21, 22, 23].map((id) => ({ viatar_id: id, proband_id: 7 }));
  const facts = { viatarId: 23, glbSha256: SHA, markers: [], presetName: null };
  const stored = new Map([[23, facts]]);

  test("is marked, unless it is stored again", () => {
    const refs = mergeStoredScanRefs(
      markRemovedScans(scanRefsForViatars(listed, stored), [22, 23], stored),
      [facts],
      "scanner",
    );
    expect(refs.filter((ref) => ref.removed).map((ref) => ref.viatarId)).toEqual([22]);
  });
});
