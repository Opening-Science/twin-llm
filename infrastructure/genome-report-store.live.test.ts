import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import { PrismaClient } from "@/generated/prisma/client";
import type { AppendInput } from "@/packages/audit/append";

import { postgresAdapter } from "./database-adapter";
import type * as GenomeReportStoreModule from "./genome-report-store";

type GenomeReportStore = typeof GenomeReportStoreModule;

/**
 * Whose DNA a genome report was made from, against a real Postgres: only an
 * "own" report counts as the person's own, a mark changes only the person's
 * own non-synthetic reports, the mark and its audit row are one transaction,
 * and the database refuses any other mark. Synthetic mode and synthetic rows
 * only. Writes audit rows, which cannot be removed, so only on a throwaway
 * database.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test infrastructure/genome-report-store.live.test.ts
 */

const runLive = Reflect.get(process.env, "RUN_LIVE") === "1";
const url = String(Reflect.get(process.env, "DATABASE_URL") ?? "");

/** Where `database()` keeps its one client; a client put here needs no other setting. */
const HOLDER = globalThis as unknown as Record<string, unknown>;
const KEY = "__twinLlmPrismaClient";

const PERSON = "genome-origin-live-person";
const OTHER = "genome-origin-live-other";
const COHORT = "genome-origin-live-cohort";
const SUBJECT = "genome-origin-live-subject";
const ACTOR = "genome-origin-live";

const rows = JSON.stringify([
  {
    rsid: "rs4244285",
    chromosome: "10",
    position: 94781859,
    reference: "G",
    genotype: null,
  },
]);

describe.skipIf(!runLive)("whose DNA a genome report was made from (RUN_LIVE=1)", () => {
  const before = { holder: HOLDER[KEY], env: { ...process.env } };
  const db = new PrismaClient({ adapter: postgresAdapter(url) });
  const store: { module?: GenomeReportStore } = {};

  const clear = async () => {
    await db.user.deleteMany({ where: { id: { in: [PERSON, OTHER] } } });
    await db.subject.deleteMany({ where: { subjectRef: SUBJECT } });
  };
  const resetEnv = async () => (await import("./env")).resetServerEnvCacheForTests();

  const report = (
    id: string,
    owner: Readonly<{ userId: string } | { subjectRef: string }>,
    origin: string,
    releasedAt: string,
  ) =>
    db.genomeReport.create({
      data: {
        id,
        ...owner,
        isSynthetic: "subjectRef" in owner,
        app: "rsid-genotypes",
        rows,
        report: "synthetic report",
        origin,
        releasedAt: new Date(releasedAt),
      },
    });

  const originOf = async (id: string) =>
    (await db.genomeReport.findUniqueOrThrow({ where: { id }, select: { origin: true } }))
      .origin;

  const log =
    (tool: string) =>
    (marked: boolean): AppendInput => ({
      actor: ACTOR,
      sessionId: "live-1",
      subjectRef: null,
      tool,
      args: { marked },
      result: { marked },
      rowCount: 0,
    });

  beforeAll(async () => {
    HOLDER[KEY] = db;
    Object.assign(process.env, {
      LOCAL_MVP: "true",
      AUTH_DISABLED: "true",
      LLM_PROVIDER: "ollama",
      DATA_MODE: "synthetic",
    });
    await resetEnv();
    store.module = await import("./genome-report-store");
  });

  afterAll(async () => {
    await clear();
    await db.$disconnect();
    HOLDER[KEY] = before.holder;
    for (const key of Object.keys(process.env))
      if (!(key in before.env)) Reflect.deleteProperty(process.env, key);
    Object.assign(process.env, before.env);
    await resetEnv();
  });

  beforeEach(async () => {
    await clear();
    for (const id of [PERSON, OTHER]) await db.user.create({ data: { id, clerkId: id } });
    await db.subject.create({
      data: { subjectRef: SUBJECT, cohortId: COHORT, isSynthetic: true },
    });
  });

  test("an own report older than a test one is still the person's own; the rest stand apart", async () => {
    await report("own-old", { userId: PERSON }, "own", "2026-10-28T09:26:31Z");
    await report("test-new", { userId: PERSON }, "test", "2027-01-02T01:52:33Z");
    await report("unmarked", { userId: PERSON }, "unknown", "2027-01-01T12:00:00Z");
    await report("theirs", { userId: OTHER }, "own", "2027-01-02T02:00:00Z");
    const { latestOwnGenomeReport, otherGenomeReports } = store.module!;
    expect((await latestOwnGenomeReport(PERSON))?.id).toBe("own-old");
    expect((await otherGenomeReports(PERSON)).map((other) => other.id)).toEqual([
      "test-new",
      "unmarked",
    ]);
  });

  test("with only test and unmarked reports, nothing counts as the person's own", async () => {
    await report("test-new", { userId: PERSON }, "test", "2027-01-02T01:52:33Z");
    await report("unmarked", { userId: PERSON }, "unknown", "2026-10-28T09:26:31Z");
    expect(await store.module!.latestOwnGenomeReport(PERSON)).toBeNull();
  });

  test("a mark changes the person's own report and writes its row in the same transaction", async () => {
    await report("unmarked", { userId: PERSON }, "unknown", "2027-01-02T01:52:33Z");
    const tool = "genome.report.mark.live-ok";
    expect(
      await store.module!.markGenomeReport(PERSON, "unmarked", "test", log(tool)),
    ).toBe(true);
    expect(await originOf("unmarked")).toBe("test");
    expect(await db.auditEvent.count({ where: { actor: ACTOR, tool } })).toBe(1);
  });

  test("another person's report and a synthetic subject's cannot be marked", async () => {
    await report("theirs", { userId: OTHER }, "unknown", "2027-01-02T01:52:33Z");
    await report("synthetic", { subjectRef: SUBJECT }, "unknown", "2027-01-02T01:52:33Z");
    const { markGenomeReport } = store.module!;
    expect(
      await markGenomeReport(PERSON, "theirs", "own", log("genome.report.mark.live-x")),
    ).toBe(false);
    expect(
      await markGenomeReport(
        PERSON,
        "synthetic",
        "own",
        log("genome.report.mark.live-x"),
      ),
    ).toBe(false);
    expect(await originOf("theirs")).toBe("unknown");
    expect(await originOf("synthetic")).toBe("unknown");
  });

  test("when the audit row cannot be written, the mark is not saved either", async () => {
    await report("unmarked", { userId: PERSON }, "unknown", "2027-01-02T01:52:33Z");
    const failing = () => {
      throw new Error("audit row refused");
    };
    let threw = false;
    try {
      await store.module!.markGenomeReport(PERSON, "unmarked", "own", failing);
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
    expect(await originOf("unmarked")).toBe("unknown");
  });

  test("the database refuses any mark but own, test or unknown", async () => {
    await report("unmarked", { userId: PERSON }, "unknown", "2027-01-02T01:52:33Z");
    let refused = false;
    try {
      await db.genomeReport.update({
        where: { id: "unmarked" },
        data: { origin: "mine" },
      });
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
    expect(await originOf("unmarked")).toBe("unknown");
  });
});
