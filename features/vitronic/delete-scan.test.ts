import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";
import {
  markRemovedScans,
  mergeStoredScanRefs,
  scanRefsForViatars,
} from "@/packages/vitronic/viatars";

import {
  deleteScan,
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

/** A store that writes down each step, in order. */
const store = (
  answers: Partial<{
    scan: StoredScan | null;
    used: readonly boolean[];
    removed: boolean;
    row: boolean;
  }> = {},
) => {
  const steps: string[] = [];
  const entries: AppendInput[] = [];
  const used = [...(answers.used ?? [])];
  const fake: ScanDeleteStore = {
    find: async () => (answers.scan === undefined ? SCAN : answers.scan),
    modelUsedElsewhere: async () => used.shift() ?? false,
    removeModel: async (_userId, sha) => {
      steps.push(`file ${sha.slice(0, 1)}`);
      return answers.removed ?? true;
    },
    removeRow: async (_userId, scan, entry) => {
      steps.push(`row ${scan.id}`);
      entries.push(entry);
      return answers.row ?? true;
    },
  };
  return { fake, steps, entries };
};

describe("deleteScan", () => {
  test("the file goes first, then the row with its log entry", async () => {
    const { fake, steps, entries } = store();
    expect(await deleteScan(fake, REQUEST)).toEqual({ ok: true, model: "deleted" });
    expect(steps).toEqual(["file a", "row snap-synthetic"]);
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

  test("a file that stays stops the delete: the scan stays listed, nothing is logged", async () => {
    const { fake, steps, entries } = store({ removed: false });
    expect(await deleteScan(fake, REQUEST)).toEqual({ ok: false, reason: "model-left" });
    expect(steps).toEqual(["file a"]);
    expect(entries).toEqual([]);
  });

  test("a file another scan uses stays, and goes with the last of them", async () => {
    const shared = store({ used: [true, true] });
    expect(await deleteScan(shared.fake, REQUEST)).toEqual({ ok: true, model: "shared" });
    expect(shared.steps).toEqual(["row snap-synthetic"]);
    // The other scan was deleted at the same moment.
    const last = store({ used: [true, false] });
    expect(await deleteScan(last.fake, REQUEST)).toEqual({ ok: true, model: "deleted" });
    expect(last.steps).toEqual(["row snap-synthetic", "file a"]);
  });

  test("no model, not stored, and changed meanwhile", async () => {
    const plain = store({ scan: { ...SCAN, glbSha256: null } });
    expect(await deleteScan(plain.fake, REQUEST)).toEqual({ ok: true, model: "none" });
    expect(plain.steps).toEqual(["row snap-synthetic"]);
    const missing = store({ scan: null });
    expect(await deleteScan(missing.fake, REQUEST)).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(missing.steps).toEqual([]);
    expect(await deleteScan(store({ row: false }).fake, REQUEST)).toEqual({
      ok: false,
      reason: "changed",
    });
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
    const refused = async (reason: "not-found" | "model-left" | "changed") => {
      const { status, body } = await call({ ok: false, reason });
      return [status, body.reason];
    };
    expect(await refused("not-found")).toEqual([404, "not-found"]);
    expect(await refused("model-left")).toEqual([500, "model-left"]);
    expect(await refused("changed")).toEqual([409, "changed"]);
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
