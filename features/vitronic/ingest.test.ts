import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  type FieldCipher,
  openJson,
  plainCipher,
  sealedCipher,
} from "@/infrastructure/field-cipher";
import type { AppendInput } from "@/packages/audit/append";
import { buildTinyGlb } from "@/packages/vitronic/tiny-glb";
import type { VitronicSummary } from "@/infrastructure/vitronic-types";

import type {
  storeExportSnapshot as StoreExportSnapshot,
  VitronicIngestInput,
  VitronicSnapshotPorts,
} from "./connection";
import type { createVitronicSyncHandler as CreateSyncHandler } from "./sync-handler";
import { SYNTHETIC_INGEST_BODY } from "./fixtures/synthetic-measurements";

const USER_ID = "user-synthetic-1";
const OTHER_USER_ID = "user-synthetic-2";
const ACTOR = "local";

/** Subject id -> owning user, as the subjects table would answer. */
const SUBJECT_OWNERS: Readonly<Record<string, string>> = {
  "sub-self": USER_ID,
  "sub-file": USER_ID,
  "sub-other": OTHER_USER_ID,
};

const recorded = {
  snapshots: [] as {
    where: unknown;
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }[],
  connectionUpdates: [] as { where: { userId: string }; data: Record<string, unknown> }[],
  appends: [] as AppendInput[],
};

const testPorts = (
  cipher: FieldCipher = plainCipher,
  stored: { id: string; glbSha256: string | null } | null = null,
): Partial<VitronicSnapshotPorts> => ({
  database: () => ({
    // Only a scanner sync opens a transaction; these ingests do not.
    $transaction: async () => {
      throw new Error("not used");
    },
    vitronicSubject: {
      findFirst: async (args: {
        where: { id: string; userId: string };
        select: { id: true };
      }) =>
        SUBJECT_OWNERS[args.where.id] === args.where.userId
          ? { id: args.where.id }
          : null,
    },
    vitronicSnapshot: {
      findUnique: async () => stored,
      findFirst: async (args: { where: { userId: string; glbSha256: string } }) =>
        meshesInUse.has(args.where.glbSha256) ? { id: "other-row" } : null,
      upsert: async (args: {
        where: { subjectId_viatarId: { subjectId: string; viatarId: number } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        recorded.snapshots.push(args);
        return {};
      },
    },
    vitronicConnection: {
      updateMany: async (args: {
        where: { userId: string };
        data: { lastSyncAt: Date };
      }) => {
        recorded.connectionUpdates.push(args);
        return { count: 0 };
      },
    },
  }),
  append: async (input) => {
    recorded.appends.push(input);
    return {
      seq: 1n,
      hash: "h",
      argsSha256: "a".repeat(64),
      resultSha256: "b".repeat(64),
    };
  },
  persistGlb,
  discardGlb,
  cipher: async () => cipher,
});

/** Mesh files some other stored snapshot points at (for the clean-up after a failed write). */
const meshesInUse = new Set<string>();

/** A synthetic install stores JSON text as it is (#141). */
const parsed = (value: unknown): unknown => JSON.parse(String(value));

const originalEnv = { ...process.env };
let dataDir = "";
let discardGlb: (userId: string, sha: string) => Promise<void>;
let removeGlb: (userId: string, sha: string) => Promise<boolean>;
let persistGlb: (
  userId: string,
  bytes: Uint8Array,
  cipher: FieldCipher,
) => Promise<string>;
let loadGlb: (
  userId: string,
  sha: string,
  cipher: FieldCipher,
) => Promise<Uint8Array | null>;
let VitronicSubjectNotOwnedError: new () => Error;
let createVitronicSyncHandler: typeof CreateSyncHandler;
let storeExportSnapshot: typeof StoreExportSnapshot;
let ingestVitronicForUser: (params: {
  readonly userId: string;
  readonly actor: string;
  readonly input: VitronicIngestInput;
  readonly ports?: Partial<VitronicSnapshotPorts>;
}) => Promise<{
  readonly summary: VitronicSummary;
  readonly glbSha256: string | null;
  readonly fhirBundle: null;
  readonly viatarId: number;
  readonly keptEarlierModel: boolean;
}>;

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "vitronic-"));
  Object.assign(process.env, {
    LOCAL_MVP: "true",
    AUTH_DISABLED: "true",
    LLM_PROVIDER: "ollama",
    DATA_MODE: "synthetic",
    DATABASE_URL: "postgresql://synthetic@localhost:1/none",
    VITRONIC_TOKEN_ENCRYPTION_KEY: "0".repeat(64),
    VITRONIC_DATA_DIR: dataDir,
  });
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
  ({ persistGlb, loadGlb, discardGlb, removeGlb } =
    await import("@/packages/vitronic/glb"));
  ({ ingestVitronicForUser, VitronicSubjectNotOwnedError, storeExportSnapshot } =
    await import("./connection"));
  ({ createVitronicSyncHandler } = await import("./sync-handler"));
});

afterAll(async () => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) Reflect.deleteProperty(process.env, key);
  }
  Object.assign(process.env, originalEnv);
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
});

beforeEach(() => {
  recorded.snapshots.length = 0;
  recorded.connectionUpdates.length = 0;
  recorded.appends.length = 0;
});

/** A synthetic mesh of its own, so tests in any order never share a file. */
const meshOf = (mark: number) => {
  const glb = buildTinyGlb();
  glb[glb.length - 1] = (glb[glb.length - 1] ?? 0) ^ mark;
  return { glb, sha: createHash("sha256").update(glb).digest("hex") };
};

describe("removing a scan's model file", () => {
  test("says gone only once the file is off the disk, sealed or plain", async () => {
    const sealed = sealedCipher({
      keyId: "0123456789abcdef",
      dataKey: Buffer.alloc(32, 7),
    });
    for (const [mark, cipher] of [
      [64, plainCipher],
      [65, sealed],
    ] as const) {
      const { glb, sha } = meshOf(mark);
      await persistGlb(USER_ID, glb, cipher);
      const files = async () =>
        (await readdir(join(dataDir, USER_ID))).filter((name) => name.startsWith(sha));
      expect(await files()).toHaveLength(1);
      expect(await removeGlb(USER_ID, sha)).toBe(true);
      expect(await files()).toEqual([]);
      // Nothing left to remove is still "gone".
      expect(await removeGlb(USER_ID, sha)).toBe(true);
    }
  });

  test("a file that cannot be removed is reported, not called gone", async () => {
    const { sha } = meshOf(66);
    // A folder in the file's place: rm refuses it, as it would a locked file.
    await mkdir(join(dataDir, USER_ID, `${sha}.glb`), { recursive: true, mode: 0o700 });
    try {
      expect(await removeGlb(USER_ID, sha)).toBe(false);
    } finally {
      await rm(join(dataDir, USER_ID, `${sha}.glb`), { recursive: true });
    }
    expect(await removeGlb(USER_ID, "../elsewhere")).toBe(false);
  });

  test("a new model takes the earlier file of the same scan off the disk", async () => {
    const [older, newer] = [meshOf(67), meshOf(68)];
    await persistGlb(USER_ID, older.glb, plainCipher);
    const ingest = () =>
      ingestVitronicForUser({
        userId: USER_ID,
        actor: ACTOR,
        input: { ...SYNTHETIC_INGEST_BODY, subjectId: "sub-file", glb: newer.glb },
        ports: testPorts(plainCipher, { id: "snap-1", glbSha256: older.sha }),
      });
    // Another scan still uses the earlier file: it stays.
    meshesInUse.add(older.sha);
    await ingest().finally(() => meshesInUse.delete(older.sha));
    expect(await loadGlb(USER_ID, older.sha, plainCipher)).toEqual(older.glb);
    await ingest();
    expect(await loadGlb(USER_ID, older.sha, plainCipher)).toBeNull();
    expect(await loadGlb(USER_ID, newer.sha, plainCipher)).toEqual(newer.glb);
    await discardGlb(USER_ID, newer.sha);
  });
});

describe("ingestVitronicForUser", () => {
  test("stores exact summary keys, leaves fhirBundle null, and hashes the glb", async () => {
    const glb = buildTinyGlb();
    const expectedSha = createHash("sha256").update(glb).digest("hex");

    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: {
        ...SYNTHETIC_INGEST_BODY,
        subjectId: "sub-self",
        glb,
        glbModelName: "avatar_3d.glb",
      },
      ports: testPorts(),
    });

    expect(result.glbSha256).toBe(expectedSha);
    expect(
      result.summary.metrics.map(
        (metric) => `${metric.key} ${metric.value} ${metric.unit}`,
      ),
    ).toEqual([
      "vitronic.property.body.height.2026-07-10 1.7 m",
      "vitronic.property.body.surface.2026-07-10 1.85 m2",
      "vitronic.property.body.volume.2026-07-10 0.065 m3",
      "vitronic.property.body.mass.2026-07-10 68 kg",
      "vitronic.property.body.bmi.2026-07-10 21 kg/m2",
    ]);
    expect(
      result.summary.metrics.every((metric) => typeof metric.unit === "string"),
    ).toBe(true);
    expect(result.fhirBundle).toBeNull();
    expect(recorded.snapshots).toHaveLength(1);
    const row = recorded.snapshots[0]?.create;
    expect(parsed(row?.summary)).toEqual(result.summary);
    expect(row?.fhirBundle).toBeNull();
    expect(row?.glbSha256).toBe(expectedSha);
    expect(row?.glbModelName).toBe("avatar_3d.glb");
    expect(row?.subjectId).toBe("sub-self");
    expect(row?.viatarId).toBe(1);

    const onDisk = await readFile(join(dataDir, USER_ID, `${expectedSha}.glb`));
    expect(createHash("sha256").update(onDisk).digest("hex")).toBe(expectedSha);
    // Owner-only whatever the umask (#144).
    expect((await stat(join(dataDir, USER_ID))).mode & 0o777).toBe(0o700);
    expect((await stat(join(dataDir, USER_ID, `${expectedSha}.glb`))).mode & 0o777).toBe(
      0o600,
    );

    expect(recorded.appends).toHaveLength(1);
    expect(recorded.appends[0]?.tool).toBe("vitronic.sync");
    expect(recorded.appends[0]?.rowCount).toBe(0);
    expect(recorded.appends[0]?.subjectRef).toBe("sub-self");
  });

  test("stores marker and measure geometry on the snapshot, not in the chat summary", async () => {
    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: {
        subjectId: "sub-self",
        scan_id: 1,
        marker: [
          {
            marker_type: "AutoMarker",
            marker_path: "head.vertex",
            label: "Vertex",
            position: [0, 0, 1.5],
          },
        ],
        height: [
          {
            height_path: "head.vertex",
            height: 1.5,
            at_marker: "head.vertex",
            details: {
              at_marker: {
                marker_type: "AutoMarker",
                marker_path: "head.vertex",
                position: [0, 0, 1.5],
                normal: [0, 0, 1],
              },
            },
          },
        ],
      },
      ports: testPorts(),
    });

    const row = recorded.snapshots[0]?.create;
    expect(Array.isArray(parsed(row?.markers))).toBe(true);
    expect((parsed(row?.markers) as { path: string }[])[0]?.path).toBe("head.vertex");
    expect(Array.isArray(parsed(row?.measures))).toBe(true);
    expect(JSON.stringify(result.summary)).not.toContain("position");
    expect(JSON.stringify(result.summary)).not.toContain("contour");
  });

  test("glb-only ingest stores a mesh without measurements", async () => {
    const glb = buildTinyGlb();
    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: {
        subjectId: "sub-file",
        glb,
        glbModelName: "avatar_3d.glb",
      },
      ports: testPorts(),
    });
    expect(result.glbSha256).toBeTruthy();
    expect(result.summary.metrics).toEqual([]);
    expect(recorded.snapshots[0]?.create.glbModelName).toBe("avatar_3d.glb");
    expect(Number.isInteger(recorded.snapshots[0]?.create.viatarId)).toBe(true);
  });

  test("a sync without a new model keeps the scan's earlier model and says so", async () => {
    const earlier = { id: "snap-1", glbSha256: "e".repeat(64) };
    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: { subjectId: "sub-self", scan_id: 4 },
      ports: testPorts(plainCipher, earlier),
    });
    const write = recorded.snapshots[0];
    expect(write?.update).not.toHaveProperty("glbSha256");
    expect(write?.update).not.toHaveProperty("glbModelName");
    expect(result.glbSha256).toBeNull();
    expect(result.keptEarlierModel).toBe(true);
  });

  test("a scan with no earlier model keeps nothing", async () => {
    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: { subjectId: "sub-self", scan_id: 5 },
      ports: testPorts(plainCipher, { id: "snap-2", glbSha256: null }),
    });
    expect(result.keptEarlierModel).toBe(false);
  });

  test("re-ingest upserts the same subjectId+viatarId and writes markers on update", async () => {
    const first = buildTinyGlb();
    await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: {
        subjectId: "sub-self",
        scan_id: 4,
        glb: first,
        glbModelName: "avatar_3d.glb",
      },
      ports: testPorts(),
    });
    const second = buildTinyGlb();
    second[second.length - 1] = (second[second.length - 1] ?? 0) ^ 1;
    await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: {
        subjectId: "sub-self",
        scan_id: 4,
        glb: second,
        glbModelName: "avatar_3d.glb",
        marker: [
          {
            marker_type: "AutoMarker",
            marker_path: "head.vertex",
            label: "Vertex",
            position: [0, 0, 1.5],
          },
        ],
      },
      ports: testPorts(),
    });
    expect(recorded.snapshots).toHaveLength(2);
    const where = { subjectId_viatarId: { subjectId: "sub-self", viatarId: 4 } };
    expect(recorded.snapshots[0]?.where).toEqual(where);
    expect(recorded.snapshots[1]?.where).toEqual(where);
    expect(recorded.snapshots[1]?.update.glbSha256).toBeTruthy();
    expect(Array.isArray(parsed(recorded.snapshots[1]?.update.markers))).toBe(true);
    expect(
      (parsed(recorded.snapshots[1]?.update.markers) as { path: string }[])[0]?.path,
    ).toBe("head.vertex");
  });
});

describe("personal mode seals the scan and its mesh (#141)", () => {
  const cipher = sealedCipher({
    keyId: "0123456789abcdef",
    dataKey: Buffer.alloc(32, 3),
  });

  test("the row holds ciphertext and the mesh file opens only with the key", async () => {
    const glb = buildTinyGlb();
    glb[glb.length - 1] = (glb[glb.length - 1] ?? 0) ^ 4;
    const sha = createHash("sha256").update(glb).digest("hex");
    const result = await ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: { ...SYNTHETIC_INGEST_BODY, subjectId: "sub-self", glb },
      ports: testPorts(cipher),
    });
    const row = recorded.snapshots[0]?.create ?? {};
    const id = String(row.id);
    expect(String(row.summary).startsWith("tlenc1.0123456789abcdef.")).toBe(true);
    expect(String(row.summary)).not.toContain("body.height");
    expect(
      openJson(cipher, "vitronic_snapshots", "summary", id, String(row.summary)),
    ).toEqual(result.summary);

    const files = await readdir(join(dataDir, USER_ID));
    expect(files).toContain(`${sha}.glb.enc`);
    expect(files).not.toContain(`${sha}.glb`);
    const onDisk = await readFile(join(dataDir, USER_ID, `${sha}.glb.enc`));
    expect(onDisk.includes(Buffer.from("glTF"))).toBe(false);
    expect((await stat(join(dataDir, USER_ID, `${sha}.glb.enc`))).mode & 0o777).toBe(
      0o600,
    );
    expect(
      Buffer.from((await loadGlb(USER_ID, sha, cipher)) ?? []).equals(Buffer.from(glb)),
    ).toBe(true);
    const otherKey = sealedCipher({
      keyId: "0123456789abcdef",
      dataKey: Buffer.alloc(32, 9),
    });
    await expect(loadGlb(USER_ID, sha, otherKey)).rejects.toThrow();
  });
});

describe("snapshot writes are scoped to the subject's owner", () => {
  test("a write naming another user's subject is refused, audited, and writes nothing", async () => {
    const glb = buildTinyGlb();
    glb[glb.length - 1] = (glb[glb.length - 1] ?? 0) ^ 2;
    const glbFile = `${createHash("sha256").update(glb).digest("hex")}.glb`;
    const attempt = ingestVitronicForUser({
      userId: USER_ID,
      actor: ACTOR,
      input: { ...SYNTHETIC_INGEST_BODY, subjectId: "sub-other", glb },
      ports: testPorts(),
    });
    await expect(attempt).rejects.toBeInstanceOf(VitronicSubjectNotOwnedError);
    expect(recorded.snapshots).toEqual([]);
    expect(recorded.connectionUpdates).toEqual([]);
    const stored = await readdir(join(dataDir, USER_ID)).catch((): string[] => []);
    expect(stored.includes(glbFile)).toBe(false);
    expect(recorded.appends).toEqual([
      {
        actor: ACTOR,
        sessionId: USER_ID,
        subjectRef: null,
        tool: "vitronic.write.refused",
        args: { subjectId: "sub-other", tool: "vitronic.sync" },
        result: { refused: true },
        rowCount: 0,
      },
    ]);
  });

  test("the owner's write sets userId on both create and update", async () => {
    await ingestVitronicForUser({
      userId: OTHER_USER_ID,
      actor: ACTOR,
      input: { subjectId: "sub-other", scan_id: 9 },
      ports: testPorts(),
    });
    expect(recorded.snapshots[0]?.where).toEqual({
      subjectId_viatarId: { subjectId: "sub-other", viatarId: 9 },
    });
    expect(recorded.snapshots[0]?.create.userId).toBe(OTHER_USER_ID);
    expect(recorded.snapshots[0]?.update.userId).toBe(OTHER_USER_ID);
  });

  test("POST /api/vitronic/sync with another user's subjectId answers 404", async () => {
    const POST = createVitronicSyncHandler({
      vitronicEnv: () => ({ encryptionKey: "synthetic", dataDir: null }),
      resolveActorId: async () => ACTOR,
      findAppUserId: async () => USER_ID,
      ingestVitronicForUser: (params) =>
        ingestVitronicForUser({ ...params, ports: testPorts() }),
      syncVitronicForUser: async () => {
        throw new Error("not used");
      },
    });

    const res = await POST(
      new Request("http://local/api/vitronic/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...SYNTHETIC_INGEST_BODY, subjectId: "sub-other" }),
      }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found." });
    expect(recorded.snapshots).toEqual([]);
    expect(recorded.appends.map((event) => event.tool)).toEqual([
      "vitronic.write.refused",
    ]);
  });
});

test("the live sync route accepts a corrected scan key and rejects invalid keys", async () => {
  const received: (number | undefined)[] = [];
  const POST = createVitronicSyncHandler({
    vitronicEnv: () => ({ encryptionKey: "synthetic", dataDir: null }),
    resolveActorId: async () => ACTOR,
    findAppUserId: async () => USER_ID,
    ingestVitronicForUser: async () => {
      throw new Error("not used");
    },
    syncVitronicForUser: async ({ probandId }) => {
      received.push(probandId);
      return { summary: { metrics: [], window: null }, glbSha256: null };
    },
  });
  const submit = (body?: unknown) =>
    POST(
      new Request("http://local/api/vitronic/sync", {
        method: "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );

  expect((await submit()).status).toBe(200);
  expect((await submit({ probandId: 42 })).status).toBe(200);
  for (const probandId of [0, -1, 1.5, "42", null, 2_147_483_648]) {
    expect((await submit({ probandId })).status).toBe(400);
  }
  expect(received).toEqual([undefined, 42]);
});

describe("an imported export is stored only under a subject its key fits", () => {
  /** Subject id -> scanner key, as the subjects table holds it now. */
  const KEYS: Readonly<Record<string, number | null>> = {
    "sub-self": 7,
    "sub-file": null,
  };

  const importPorts = (
    stored: { id: string; glbSha256: string | null } | null = null,
  ): Partial<VitronicSnapshotPorts> => {
    const base = testPorts(plainCipher, stored).database!();
    return {
      ...testPorts(),
      database: () => ({
        ...base,
        $transaction: async (work) =>
          work({
            vitronicSubject: {
              // Counts a row only if its key is the one the write expects.
              updateMany: async ({ where }) => ({
                count:
                  SUBJECT_OWNERS[where.id] === where.userId &&
                  KEYS[where.id] === where.probandId
                    ? 1
                    : 0,
              }),
            },
            vitronicSnapshot: {
              findFirst: async () => null,
              upsert: base.vitronicSnapshot.upsert,
            },
            vitronicConnection: {
              update: async () => ({}),
              updateMany: base.vitronicConnection.updateMany,
            },
          }),
      }),
    };
  };

  const store = (subjectId: string, exportKey: number | null) =>
    storeExportSnapshot({
      userId: USER_ID,
      actor: ACTOR,
      exportKey,
      input: { subjectId, scan_id: "4242", viatar: { viatar_id: 4242 } },
      ports: importPorts(),
    });

  test("a subject with a key takes an export carrying that key", async () => {
    await store("sub-self", 7);
    expect(recorded.snapshots).toHaveLength(1);
  });

  test("a subject made from files, with no key, takes any export", async () => {
    await store("sub-file", 8);
    expect(recorded.snapshots).toHaveLength(1);
  });

  test("a refused write removes the model file it stored, so no scan is left out of reach", async () => {
    const glb = buildTinyGlb();
    const attempt = storeExportSnapshot({
      userId: USER_ID,
      actor: ACTOR,
      exportKey: 8,
      input: { subjectId: "sub-self", scan_id: "4243", viatar: { viatar_id: 4243 }, glb },
      ports: importPorts(),
    });
    await expect(attempt).rejects.toThrow();
    const sha = createHash("sha256").update(glb).digest("hex");
    expect(await loadGlb(USER_ID, sha, plainCipher)).toBeNull();
  });

  test("a refused write of the same model leaves no file once its scan was deleted", async () => {
    const { glb, sha } = meshOf(69);
    // Read before the delete: the scan had this model. No stored scan has it any more.
    const attempt = storeExportSnapshot({
      userId: USER_ID,
      actor: ACTOR,
      exportKey: 8,
      input: { subjectId: "sub-self", scan_id: "4245", viatar: { viatar_id: 4245 }, glb },
      ports: importPorts({ id: "snap-deleted", glbSha256: sha }),
    });
    await expect(attempt).rejects.toThrow();
    expect(await loadGlb(USER_ID, sha, plainCipher)).toBeNull();
  });

  test("a refused write keeps a model file another snapshot points at", async () => {
    const glb = buildTinyGlb();
    glb[glb.length - 1] = (glb[glb.length - 1] ?? 0) ^ 2;
    const sha = createHash("sha256").update(glb).digest("hex");
    await persistGlb(USER_ID, glb, plainCipher);
    meshesInUse.add(sha);
    try {
      const attempt = storeExportSnapshot({
        userId: USER_ID,
        actor: ACTOR,
        exportKey: 8,
        input: {
          subjectId: "sub-self",
          scan_id: "4244",
          viatar: { viatar_id: 4244 },
          glb,
        },
        ports: importPorts(),
      });
      await expect(attempt).rejects.toThrow();
      expect(await loadGlb(USER_ID, sha, plainCipher)).toEqual(glb);
    } finally {
      meshesInUse.delete(sha);
      // Another test here expects this mesh not to be on disk, in any order.
      await discardGlb(USER_ID, sha);
    }
  });

  test("an export carrying another key is refused in the transaction", async () => {
    await expect(store("sub-self", 8)).rejects.toThrow();
    await expect(store("sub-self", null)).rejects.toThrow();
    expect(recorded.snapshots).toHaveLength(0);
  });
});
