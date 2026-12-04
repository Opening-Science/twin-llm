import { describe, expect, test } from "bun:test";

import { append } from "./append";
import {
  GENESIS_PREV_HASH,
  hashLink,
  hmacSha256Hex,
  PLAIN_DIGEST,
  sha256Hex,
  SUBJECT_KEY_DIGEST,
  toCanonicalJson,
} from "./hash";
import { type MemoryAuditRow, memoryAuditDb } from "./memory-audit-db.test-helpers";
import { datasetKeyRef, destroySubjectKey, ownerKeyRef } from "./subject-keys";
import { verifyChain } from "./verify-chain";

/**
 * Crypto-shredding of audit digests (docs/privacy-design.md 2.8): what an
 * attacker holding the rows can and cannot confirm, before and after a
 * subject's key is destroyed, and that the chain holds across both schemes.
 */

const SUBJECT = "6f1c2a9e-0b7d-4c1e-9a55-2f3e4d5c6b7a";
const SYNTHETIC = "synthetic-subject-a";

/** Every day of 2026: the guesses for a low-entropy argument. */
const DAYS_2026 = Array.from({ length: 365 }, (_, index) =>
  new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
);

const argsFor = (day: string) => ({ day, marker: "heart_rate" });

const write = (
  client: ReturnType<typeof memoryAuditDb>["client"],
  subjectRef: string | null,
  day: string,
) =>
  append(client as never, {
    actor: "local",
    sessionId: "turn-shred",
    subjectRef,
    tool: "personal.read.day",
    args: argsFor(day),
    result: { value: 61 },
    rowCount: 1,
  });

/** The day whose plain SHA-256 matches the digest, by trying every day. */
const plainGuess = (digest: string): string | null =>
  DAYS_2026.find((day) => sha256Hex(toCanonicalJson(argsFor(day))) === digest) ?? null;

/** The same search with a key the attacker holds. */
const keyedGuess = (key: Uint8Array, digest: string): string | null =>
  DAYS_2026.find((day) => hmacSha256Hex(key, toCanonicalJson(argsFor(day))) === digest) ??
  null;

describe("a plain digest (the weakness)", () => {
  test("a row with no subject keeps plain SHA-256, which a list of dates recovers", async () => {
    const { client, events } = memoryAuditDb();
    await write(client, null, "2026-11-30");
    expect(events[0].digestScheme).toBe(PLAIN_DIGEST);
    expect(plainGuess(events[0].argsSha256)).toBe("2026-11-30");
  });
});

describe("keyed digests for a subject", () => {
  test("a subject's row is HMAC-SHA256 under its own key, not plain SHA-256", async () => {
    const { client, events, keys } = memoryAuditDb();
    await write(client, SUBJECT, "2026-11-30");
    const key = keys.get(SUBJECT);
    expect(key?.length).toBe(32);
    expect(events[0].digestScheme).toBe(SUBJECT_KEY_DIGEST);
    expect(plainGuess(events[0].argsSha256)).toBe(null);
    // Whoever holds the key can still check a guess; that is what shredding removes.
    expect(keyedGuess(key!, events[0].argsSha256)).toBe("2026-11-30");
    expect(events[0].resultSha256).toBe(
      hmacSha256Hex(key!, toCanonicalJson({ value: 61 })),
    );
  });

  test("after the key is destroyed, no guess matches, not even under a new key", async () => {
    const { client, events, keys } = memoryAuditDb();
    await write(client, SUBJECT, "2026-11-30");
    const shredded = events[0];

    expect(await destroySubjectKey(client as never, SUBJECT)).toBe(true);
    expect(keys.has(SUBJECT)).toBe(false);

    expect(plainGuess(shredded.argsSha256)).toBe(null);
    // A later row for the same ref gets a fresh key, which opens nothing old.
    await write(client, SUBJECT, "2026-11-30");
    const fresh = keys.get(SUBJECT)!;
    expect(keyedGuess(fresh, shredded.argsSha256)).toBe(null);
    expect(events[1].argsSha256).not.toBe(shredded.argsSha256);
  });

  test("two subjects never share a key, so one shred leaves the other checkable", async () => {
    const other = "0a0b0c0d-1e2f-4a5b-8c6d-7e8f9a0b1c2d";
    const { client, events, keys } = memoryAuditDb();
    await write(client, SUBJECT, "2026-03-01");
    await write(client, other, "2026-03-01");
    expect(events[0].argsSha256).not.toBe(events[1].argsSha256);
    await destroySubjectKey(client as never, SUBJECT);
    expect([...keys.keys()]).toEqual([other]);
    expect(keyedGuess(keys.get(other)!, events[1].argsSha256)).toBe("2026-03-01");
  });

  test("a synthetic warehouse subject gets no key and stays plain", async () => {
    const { client, events, keys } = memoryAuditDb({ syntheticSubjects: [SYNTHETIC] });
    await write(client, SYNTHETIC, "2026-05-05");
    expect(keys.size).toBe(0);
    expect(events[0].digestScheme).toBe(PLAIN_DIGEST);
    expect(events[0].argsSha256).toBe(sha256Hex(toCanonicalJson(argsFor("2026-05-05"))));
  });
});

describe("the person's own rows and imported datasets (keyRef)", () => {
  /** The pharmacogene sites a dump reader would try for a `genome.dna_ask` row. */
  const RSIDS = ["rs4244285", "rs4986893", "rs12248560", "rs1057910", "rs3892097"];
  const FILE_SHA = sha256Hex("a lab export the attacker also holds");

  const cases = [
    {
      name: "a personal-mode wearable tool result",
      keyRef: ownerKeyRef("local"),
      tool: "hrv_trend",
      args: { source: "oura", start: "2026-11-01", end: "2026-11-30" },
      result: { n: 1, median: 41 },
      guesses: [41, 42, 43].map((median) => ({ n: 1, median })),
      field: "resultSha256" as const,
    },
    {
      name: "a genome.dna_ask row",
      keyRef: ownerKeyRef("local"),
      tool: "genome.dna_ask",
      args: { rsid: "rs4244285", report_id: "report-1" },
      result: { code: "NOT_IN_REPORT" },
      guesses: RSIDS.map((rsid) => ({ rsid, report_id: "report-1" })),
      field: "argsSha256" as const,
    },
    {
      name: "an import row with the file's SHA-256",
      keyRef: datasetKeyRef("ds-1"),
      tool: "personal-data.save",
      args: { kind: "lab-csv", bytes: 812, sha256: FILE_SHA },
      result: { stored: true, dataset_id: "ds-1", rows: 9, unmapped: 0 },
      guesses: [{ kind: "lab-csv", bytes: 812, sha256: FILE_SHA }],
      field: "argsSha256" as const,
    },
  ];

  for (const each of cases) {
    test(`${each.name}: keyed, and unguessable once its key is destroyed`, async () => {
      const { client, events, keys } = memoryAuditDb();
      await append(client as never, {
        actor: "local",
        sessionId: "turn-own",
        subjectRef: null,
        keyRef: each.keyRef,
        tool: each.tool,
        args: each.args,
        result: each.result,
        rowCount: 1,
      });
      const row = events[0];
      const digest = row[each.field];
      const matches = (key: Uint8Array | null) =>
        each.guesses.filter(
          (guess) =>
            (key === null
              ? sha256Hex(toCanonicalJson(guess))
              : hmacSha256Hex(key, toCanonicalJson(guess))) === digest,
        ).length;

      expect(row.digestScheme).toBe(SUBJECT_KEY_DIGEST);
      expect(row.subjectRef).toBe(null);
      expect(matches(null)).toBe(0);
      expect(matches(keys.get(each.keyRef)!)).toBe(1);

      expect(await destroySubjectKey(client as never, each.keyRef)).toBe(true);
      expect(keys.size).toBe(0);
      expect(matches(null)).toBe(0);
      expect(await verifyChain(client as never)).toEqual({
        ok: true,
        brokenAtSeq: null,
        checked: 1,
        total: 1,
        latestHash: row.hash,
      });
    });
  }
});

describe("the deletion destroys the key", () => {
  test("destroying is true once, then false; a subject without rows has none", async () => {
    const { client, keys } = memoryAuditDb();
    await write(client, SUBJECT, "2026-11-30");
    expect(keys.has(SUBJECT)).toBe(true);
    expect(await destroySubjectKey(client as never, SUBJECT)).toBe(true);
    expect(await destroySubjectKey(client as never, SUBJECT)).toBe(false);
    expect(await destroySubjectKey(client as never, "never-audited")).toBe(false);
    expect(keys.size).toBe(0);
  });
});

/**
 * A row as `append` wrote it before digest schemes existed: plain digests,
 * and a hash over the canonical JSON without `digest_scheme`. Computed here
 * by hand, so the test fails if the old rows' hash ever changes.
 */
const legacyRow = (prev: MemoryAuditRow | null, index: number): MemoryAuditRow => {
  const seq = BigInt(index + 1);
  const prevHash = prev?.hash ?? GENESIS_PREV_HASH;
  const ts = new Date(Date.UTC(2026, 9, 1, 0, 0, index));
  const argsSha256 = sha256Hex(toCanonicalJson({ cohort_id: `old-${index}` }));
  const resultSha256 = sha256Hex(toCanonicalJson({ subjects: [] }));
  const subjectRef = index % 2 === 0 ? null : SUBJECT;
  const hash = hashLink(prevHash, {
    actor: "local",
    args_sha256: argsSha256,
    prev_hash: prevHash,
    result_sha256: resultSha256,
    row_count: 0,
    seq: index + 1,
    session_id: "turn-old",
    subject_ref: subjectRef,
    tool: "list_subjects",
    ts: ts.toISOString(),
  });
  return {
    seq,
    ts,
    actor: "local",
    sessionId: "turn-old",
    subjectRef,
    tool: "list_subjects",
    argsSha256,
    resultSha256,
    rowCount: 0,
    // What the migration's default gives every existing row.
    digestScheme: PLAIN_DIGEST,
    prevHash,
    hash,
  };
};

describe("the chain across old and new rows", () => {
  const mixedChain = async () => {
    const db = memoryAuditDb({ syntheticSubjects: [SYNTHETIC] });
    for (let index = 0; index < 4; index += 1) {
      db.events.push(legacyRow(db.events.at(-1) ?? null, index));
    }
    await write(db.client, SUBJECT, "2026-11-01");
    await write(db.client, null, "2026-11-02");
    await write(db.client, SYNTHETIC, "2026-11-03");
    await write(db.client, SUBJECT, "2026-11-04");
    return db;
  };

  test("old plain rows, then keyed and plain rows, verify as one chain", async () => {
    const { client, events } = await mixedChain();
    expect(events.map((row) => row.digestScheme)).toEqual([
      PLAIN_DIGEST,
      PLAIN_DIGEST,
      PLAIN_DIGEST,
      PLAIN_DIGEST,
      SUBJECT_KEY_DIGEST,
      PLAIN_DIGEST,
      PLAIN_DIGEST,
      SUBJECT_KEY_DIGEST,
    ]);
    expect(await verifyChain(client as never)).toEqual({
      ok: true,
      brokenAtSeq: null,
      checked: 8,
      total: 8,
      latestHash: events[7].hash,
    });
  });

  test("the chain still verifies after the subject's key is destroyed", async () => {
    const { client, events, keys } = await mixedChain();
    await destroySubjectKey(client as never, SUBJECT);
    expect(keys.size).toBe(0);
    expect(await verifyChain(client as never)).toEqual({
      ok: true,
      brokenAtSeq: null,
      checked: 8,
      total: 8,
      latestHash: events[7].hash,
    });
  });

  test("relabelling a keyed row as plain breaks the chain at that row", async () => {
    const { client, events } = await mixedChain();
    events[4].digestScheme = PLAIN_DIGEST;
    expect(await verifyChain(client as never)).toEqual({
      ok: false,
      brokenAtSeq: 5,
      checked: 5,
      total: 8,
      latestHash: events[7].hash,
    });
  });
});
