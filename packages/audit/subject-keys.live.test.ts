import { afterAll, describe, expect, test } from "bun:test";

import { PrismaClient } from "@/generated/prisma/client";
import { postgresAdapter } from "@/infrastructure/database-adapter";

import { append } from "./append";
import { PLAIN_DIGEST, SUBJECT_KEY_DIGEST } from "./hash";
import { datasetKeyRef, ownerKeyRef } from "./subject-keys";
import { firstBrokenIndex } from "./verify-chain";

/**
 * The crypto-shred against a real Postgres: deleting what a key belongs to (a
 * BodyLoop subject by its user's cascade, an imported dataset, the user, a
 * warehouse subject) deletes the key through the triggers of migration
 * `20261201120000_audit_subject_keys`, and the rows each test wrote still
 * verify. Writes audit rows, which cannot be removed, so only on a throwaway
 * database.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test packages/audit/subject-keys.live.test.ts
 */

const runLive = Reflect.get(process.env, "RUN_LIVE") === "1";
const url = String(Reflect.get(process.env, "DATABASE_URL") ?? "");

const USER = "audit-shred-live-user";
const SCAN_SUBJECT = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";
const WAREHOUSE_SUBJECT = "audit-shred-live-subject";
const SYNTHETIC_SUBJECT = "audit-shred-live-synthetic";
const COHORT = "audit-shred-live";
const DATASET = "audit-shred-live-dataset";

describe.skipIf(!runLive)("audit keys go with their subject (RUN_LIVE=1)", () => {
  const db = new PrismaClient({ adapter: postgresAdapter(url) });

  const clear = async () => {
    await db.user.deleteMany({ where: { id: USER } });
    await db.subject.deleteMany({ where: { cohortId: COHORT } });
  };

  afterAll(async () => {
    await clear();
    await db.$disconnect();
  });

  const audit = (subjectRef: string) =>
    append(db, {
      actor: "audit-shred-live",
      sessionId: "audit-shred-live",
      subjectRef,
      tool: "audit.shred.live",
      args: { day: "2026-11-30" },
      result: { value: 61 },
      rowCount: 1,
    });

  const hasKey = async (subjectRef: string) =>
    (await db.auditSubjectKey.count({ where: { subjectRef } })) === 1;

  /**
   * True when this test's rows, from `fromSeq` on, still hash and link. Only
   * its own rows: other live probes on the same database (db:verify's audit
   * probe) leave earlier rows broken on purpose.
   */
  const ownRowsHold = async (fromSeq: bigint) => {
    const rows = await db.auditEvent.findMany({
      where: { seq: { gte: fromSeq } },
      orderBy: { seq: "asc" },
    });
    return rows.length > 0 && firstBrokenIndex(rows, rows[0].prevHash) === -1;
  };

  test("deleting a user deletes its BodyLoop subject's key by cascade", async () => {
    await clear();
    await db.user.create({ data: { id: USER, clerkId: USER } });
    await db.vitronicSubject.create({
      data: {
        id: SCAN_SUBJECT,
        userId: USER,
        label: "sealed",
        source: "file",
        consentRecordedAt: new Date(),
        consentBy: "audit-shred-live",
        consentNote: "sealed",
      },
    });
    const row = await audit(SCAN_SUBJECT);
    const stored = await db.auditEvent.findUnique({ where: { seq: row.seq } });
    expect(stored?.digestScheme).toBe(SUBJECT_KEY_DIGEST);
    expect(await hasKey(SCAN_SUBJECT)).toBe(true);

    await db.user.delete({ where: { id: USER } });
    expect(await hasKey(SCAN_SUBJECT)).toBe(false);
    expect(await ownRowsHold(row.seq)).toBe(true);
  });

  test("deleting a dataset deletes its key; deleting the user deletes theirs", async () => {
    await clear();
    await db.user.create({ data: { id: USER, clerkId: USER } });
    await db.personalDataset.create({
      data: {
        id: DATASET,
        userId: USER,
        kind: "lab-csv",
        name: "sealed",
        sourceFileName: "sealed",
        sha256: "sealed",
        byteSize: 1,
        rowCount: 1,
      },
    });
    const own = (keyRef: string) =>
      append(db, {
        actor: USER,
        sessionId: "audit-shred-live",
        subjectRef: null,
        keyRef,
        tool: "audit.shred.live",
        args: { sha256: "f".repeat(64) },
        result: { stored: true },
        rowCount: 1,
      });
    const first = await own(datasetKeyRef(DATASET));
    await own(ownerKeyRef(USER));
    expect(await hasKey(datasetKeyRef(DATASET))).toBe(true);
    expect(await hasKey(ownerKeyRef(USER))).toBe(true);

    await db.personalDataset.delete({ where: { id: DATASET } });
    expect(await hasKey(datasetKeyRef(DATASET))).toBe(false);
    expect(await hasKey(ownerKeyRef(USER))).toBe(true);

    await db.user.delete({ where: { id: USER } });
    expect(await hasKey(ownerKeyRef(USER))).toBe(false);
    expect(await ownRowsHold(first.seq)).toBe(true);
  });

  test("deleting a warehouse subject deletes its key; a synthetic one never had one", async () => {
    await clear();
    await db.subject.createMany({
      data: [
        { subjectRef: WAREHOUSE_SUBJECT, cohortId: COHORT, isSynthetic: false },
        { subjectRef: SYNTHETIC_SUBJECT, cohortId: COHORT, isSynthetic: true },
      ],
    });
    const first = await audit(WAREHOUSE_SUBJECT);
    const synthetic = await audit(SYNTHETIC_SUBJECT);
    expect(
      (await db.auditEvent.findUnique({ where: { seq: synthetic.seq } }))?.digestScheme,
    ).toBe(PLAIN_DIGEST);
    expect(await hasKey(WAREHOUSE_SUBJECT)).toBe(true);
    expect(await hasKey(SYNTHETIC_SUBJECT)).toBe(false);

    await db.subject.deleteMany({ where: { cohortId: COHORT } });
    expect(await hasKey(WAREHOUSE_SUBJECT)).toBe(false);
    expect(await ownRowsHold(first.seq)).toBe(true);
  });
});
