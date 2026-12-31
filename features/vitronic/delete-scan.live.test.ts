import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@/generated/prisma/client";
import { postgresAdapter } from "@/infrastructure/database-adapter";
import { plainCipher } from "@/infrastructure/field-cipher";
import { buildTinyGlb } from "@/packages/vitronic/tiny-glb";

import { deleteScan } from "./delete-scan";
import type { scanDeleteStore as ScanDeleteStoreOf } from "./delete-scan-store";

/**
 * Deleting a body scan against a real Postgres and real files in a temporary
 * folder: the row, the pin, the file and the log entry. Synthetic scans only.
 * Writes audit rows, which cannot be removed, so only on a throwaway database.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test features/vitronic/delete-scan.live.test.ts
 */

const runLive = Reflect.get(process.env, "RUN_LIVE") === "1";
const url = String(Reflect.get(process.env, "DATABASE_URL") ?? "");

const USER = "scan-delete-live-user";
const OTHER = "scan-delete-live-other";
const SCANNED = "scan-delete-live-scanned";
const IMPORTED = "scan-delete-live-imported";
const ACTOR = "scan-delete-live";

describe.skipIf(!runLive)("deleting a body scan (RUN_LIVE=1)", () => {
  const db = new PrismaClient({ adapter: postgresAdapter(url) });
  const before = { ...process.env };
  // Set in beforeAll: the folder must be named before the modules read it.
  const live: {
    dir: string;
    store?: ReturnType<typeof ScanDeleteStoreOf>;
    persist?: (mark: number) => Promise<string>;
  } = { dir: "" };

  const clear = () => db.user.deleteMany({ where: { id: { in: [USER, OTHER] } } });
  const resetEnv = async () =>
    (await import("@/infrastructure/env")).resetServerEnvCacheForTests();

  beforeAll(async () => {
    live.dir = await mkdtemp(join(tmpdir(), "scan-delete-"));
    Object.assign(process.env, {
      LOCAL_MVP: "true",
      AUTH_DISABLED: "true",
      LLM_PROVIDER: "ollama",
      DATA_MODE: "synthetic",
      VITRONIC_TOKEN_ENCRYPTION_KEY: "0".repeat(64),
      VITRONIC_DATA_DIR: live.dir,
    });
    await resetEnv();
    const { scanDeleteStore } = await import("./delete-scan-store");
    const { persistGlb } = await import("@/packages/vitronic/glb");
    live.store = scanDeleteStore(() => db);
    live.persist = (mark) => {
      const glb = buildTinyGlb();
      glb[glb.length - 1] = (glb[glb.length - 1] ?? 0) ^ mark;
      return persistGlb(USER, glb, plainCipher);
    };
  });

  afterAll(async () => {
    await clear();
    await db.$disconnect();
    for (const key of Object.keys(process.env))
      if (!(key in before)) Reflect.deleteProperty(process.env, key);
    Object.assign(process.env, before);
    await resetEnv();
    await rm(live.dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await clear();
    for (const id of [USER, OTHER]) await db.user.create({ data: { id, clerkId: id } });
    for (const [id, probandId] of [
      [SCANNED, 7],
      [IMPORTED, null],
    ] as const)
      await db.vitronicSubject.create({
        data: {
          id,
          userId: USER,
          label: "synthetic",
          source: probandId === null ? "file" : "scanner",
          probandId,
          defaultViatarId: 22,
          consentRecordedAt: new Date(),
          consentBy: "synthetic",
          consentNote: "synthetic",
        },
      });
  });

  const storeScan = (subjectId: string, viatarId: number, glbSha256: string | null) =>
    db.vitronicSnapshot.create({
      data: { userId: USER, subjectId, viatarId, summary: "{}", glbSha256 },
    });
  const files = () => readdir(join(live.dir, USER)).catch(() => []);
  const remove = (subjectId: string, viatarId: number, userId = USER) => {
    if (!live.store) throw new Error("the store was not set up");
    return deleteScan(live.store, { userId, actor: ACTOR, subjectId, viatarId });
  };
  const persist = async (mark: number) => {
    if (!live.persist) throw new Error("the files were not set up");
    return live.persist(mark);
  };
  const logged = () =>
    db.auditEvent.count({ where: { actor: ACTOR, tool: "vitronic.scan.delete" } });
  const subject = (id: string) =>
    db.vitronicSubject.findUniqueOrThrow({
      where: { id },
      select: { defaultViatarId: true, removedViatarIds: true },
    });

  test("the row, the file and the pin go; the number stays and one entry is logged", async () => {
    await storeScan(SCANNED, 22, await persist(1));
    await storeScan(SCANNED, 23, await persist(2));
    const entries = await logged();
    expect(await files()).toHaveLength(2);
    expect(await remove(SCANNED, 22)).toEqual({ ok: true, model: "deleted" });
    expect(await files()).toHaveLength(1);
    const left = await db.vitronicSnapshot.findMany({ where: { userId: USER } });
    expect(left.map((row) => row.viatarId)).toEqual([23]);
    expect(await subject(SCANNED)).toEqual({
      defaultViatarId: null,
      removedViatarIds: [22],
    });
    expect(await logged()).toBe(entries + 1);
    expect(await remove(SCANNED, 22)).toEqual({ ok: false, reason: "not-found" });
    // Fetched again by hand and deleted again: the number is kept once.
    await storeScan(SCANNED, 22, null);
    expect(await remove(SCANNED, 22)).toEqual({ ok: true, model: "none" });
    expect((await subject(SCANNED)).removedViatarIds).toEqual([22]);
  });

  test("a file two scans share goes with the last of them; no scanner, no number kept", async () => {
    const sha = await persist(3);
    await storeScan(SCANNED, 22, sha);
    await storeScan(IMPORTED, 5, sha);
    const here = await files();
    expect(await remove(IMPORTED, 5)).toEqual({ ok: true, model: "shared" });
    expect(await files()).toEqual(here);
    expect(await subject(IMPORTED)).toEqual({
      defaultViatarId: 22,
      removedViatarIds: [],
    });
    expect(await remove(SCANNED, 22)).toEqual({ ok: true, model: "deleted" });
    expect(await files()).not.toContain(`${sha}.glb`);
  });

  test("another person's scan is not found, and nothing of it changes", async () => {
    const sha = await persist(4);
    await storeScan(SCANNED, 22, sha);
    const entries = await logged();
    expect(await remove(SCANNED, 22, OTHER)).toEqual({ ok: false, reason: "not-found" });
    expect(await db.vitronicSnapshot.count({ where: { userId: USER } })).toBe(1);
    expect(await files()).toContain(`${sha}.glb`);
    expect(await logged()).toBe(entries);
  });

  test("without its log entry the row is not deleted", async () => {
    const scan = await storeScan(SCANNED, 22, null);
    if (!live.store) throw new Error("the store was not set up");
    const attempt = live.store.removeRow(USER, scan, {
      actor: ACTOR,
      sessionId: USER,
      subjectRef: SCANNED,
      tool: "vitronic.scan.delete",
      args: {},
      result: {},
      // Not a whole number: Postgres refuses the entry.
      rowCount: Number.NaN,
    });
    await expect(attempt).rejects.toThrow();
    expect(await db.vitronicSnapshot.count({ where: { id: scan.id } })).toBe(1);
    expect(await subject(SCANNED)).toEqual({
      defaultViatarId: 22,
      removedViatarIds: [],
    });
  });
});
