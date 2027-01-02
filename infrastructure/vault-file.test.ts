import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  parseVaultRecord,
  readVaultRecord,
  serializeVaultRecord,
  type VaultRecord,
  vaultFilePath,
  vaultUserKey,
  VaultFileChangedError,
  writeVaultRecord,
} from "./vault-file";

const dir = mkdtempSync(join(tmpdir(), "twinllm-vault-file-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const wrapped = {
  kdf: {
    name: "argon2id",
    memoryKiB: 65_536,
    passes: 3,
    parallelism: 1,
    salt: "AgICAgICAgICAgICAgICAg",
  },
  iv: "AQEBAQEBAQEBAQEB",
  data: "c3ludGhldGlj",
} as const;

const RECORD: VaultRecord = {
  v: 1,
  userKey: vaultUserKey("actor-synthetic"),
  keyId: "0123456789abcdef",
  createdAt: "2026-10-31T00:00:00.000Z",
  updatedAt: "2026-10-31T00:00:00.000Z",
  passphrase: wrapped,
  recovery: {
    ...wrapped,
    kdf: { name: "scrypt", N: 131_072, r: 8, p: 1, salt: "AgICAgICAgICAgICAgICAg" },
  },
};

describe("the vault file (#142)", () => {
  test("the file name is a hash of the actor, never the actor id", () => {
    expect(vaultUserKey("actor-synthetic")).toMatch(/^[0-9a-f]{32}$/);
    expect(vaultFilePath("/state", "actor-synthetic")).toBe(
      `/state/vault/${vaultUserKey("actor-synthetic")}.json`,
    );
    expect(vaultFilePath("/state", "actor-synthetic")).not.toContain("actor");
  });

  test("KDF parameters and salts survive a round trip", () => {
    expect(parseVaultRecord(serializeVaultRecord(RECORD))).toEqual(RECORD);
  });

  test("anything else is not a record", () => {
    expect(parseVaultRecord("not json")).toBe(null);
    expect(parseVaultRecord(JSON.stringify({ ...RECORD, v: 2 }))).toBe(null);
    expect(
      parseVaultRecord(
        JSON.stringify({ ...RECORD, passphrase: { ...wrapped, kdf: { name: "md5" } } }),
      ),
    ).toBe(null);
  });

  test("written owner-only, read back, and a missing or broken file says so", async () => {
    expect(await readVaultRecord(dir, "actor-synthetic")).toEqual({ kind: "missing" });
    await writeVaultRecord(dir, "actor-synthetic", RECORD, null);
    expect(await readVaultRecord(dir, "actor-synthetic")).toEqual({
      kind: "found",
      record: RECORD,
    });
    expect(statSync(join(dir, "vault")).mode & 0o777).toBe(0o700);
    expect(statSync(vaultFilePath(dir, "actor-synthetic")).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(dir, "vault"))).toEqual([
      `${vaultUserKey("actor-synthetic")}.json`,
    ]);
    writeFileSync(vaultFilePath(dir, "actor-broken"), "{", { mode: 0o600 });
    expect(await readVaultRecord(dir, "actor-broken")).toEqual({ kind: "unreadable" });
  });

  test("a record made from an older file never replaces a newer one", async () => {
    const actor = "actor-two-writers";
    const rotated = { ...RECORD, keyId: "bbbbbbbbbbbbbbbb" };
    const late = { ...RECORD, updatedAt: "2026-12-01T00:00:00.000Z" };
    await writeVaultRecord(dir, actor, RECORD, null);
    await writeVaultRecord(dir, actor, rotated, RECORD);
    await expect(writeVaultRecord(dir, actor, late, RECORD)).rejects.toBeInstanceOf(
      VaultFileChangedError,
    );
    // Nor does a second setup, nor anything over a file that cannot be read.
    await expect(writeVaultRecord(dir, actor, late, null)).rejects.toThrow();
    expect(await readVaultRecord(dir, actor)).toEqual({ kind: "found", record: rotated });
    writeFileSync(vaultFilePath(dir, "actor-garbled"), "{", { mode: 0o600 });
    await expect(writeVaultRecord(dir, "actor-garbled", late, null)).rejects.toThrow();
  });

  test("of several writers that read the same file, exactly one wins", async () => {
    const actor = "actor-race";
    await writeVaultRecord(dir, actor, RECORD, null);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, index) =>
        writeVaultRecord(
          dir,
          actor,
          { ...RECORD, updatedAt: `2026-12-0${index + 1}T00:00:00.000Z` },
          RECORD,
        ),
      ),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      readdirSync(join(dir, "vault")).filter((name) => /lock|tmp/.test(name)),
    ).toEqual([]);
  });

  test("a lock left by a crash does not block the file for good", async () => {
    const actor = "actor-crash";
    await writeVaultRecord(dir, actor, RECORD, null);
    const lock = `${vaultFilePath(dir, actor)}.lock`;
    writeFileSync(lock, "");
    utimesSync(lock, new Date(0), new Date(0));
    const next = { ...RECORD, updatedAt: "2026-12-01T00:00:00.000Z" };
    await writeVaultRecord(dir, actor, next, RECORD);
    expect(await readVaultRecord(dir, actor)).toEqual({ kind: "found", record: next });
  });
});
