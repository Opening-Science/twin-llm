import { describe, expect, test } from "bun:test";

import { newDataKey, newKeyId, newRecoveryCode } from "../../infrastructure/vault-crypto";
import { type VaultRecord } from "../../infrastructure/vault-file";
import { TEST_KDF_COST } from "../../tests/support/vault-kdf-cost";
import { sealRecord } from "../../features/vault/vault-service";
import { rotationEnd } from "./rotation-end";

const NOW = new Date("2027-01-02T00:00:00.000Z");

const rotating = async (): Promise<VaultRecord> =>
  sealRecord({
    actorId: "actor-synthetic",
    keyId: newKeyId(),
    dek: newDataKey(),
    passphrase: "synthetic passphrase one",
    recoveryCode: newRecoveryCode(),
    createdAt: "2026-12-01T00:00:00.000Z",
    now: new Date("2026-12-01T00:00:00.000Z"),
    argon2: false,
    kdfCost: TEST_KDF_COST,
    retiring: [{ keyId: newKeyId(), dataKey: newDataKey() }],
  });

describe("the end of a rotation", () => {
  test("drops the old key and an unlocker added meanwhile, and says so", async () => {
    const worked = await rotating();
    const added = {
      kind: "device",
      id: "0123456789abcdef",
      name: "Synthetic app",
      createdAt: worked.createdAt,
      salt: "AAAA",
      keys: [],
      channelKey: "AAAA",
    } as const;
    const record = {
      ...worked,
      unlockers: [added],
      passphraseTypedAt: worked.createdAt,
    };
    const end = rotationEnd({ kind: "found", record }, worked, NOW);
    expect(end?.hadUnlockers).toBe(true);
    expect(end?.seen).toBe(record);
    const { retiring: _retired, ...kept } = worked;
    expect(end?.finished).toEqual({ ...kept, updatedAt: NOW.toISOString() });
  });

  test("keeps a passphrase that was changed meanwhile", async () => {
    const worked = await rotating();
    const recovered = { ...worked, passphrase: worked.recovery };
    const end = rotationEnd({ kind: "found", record: recovered }, worked, NOW);
    expect(end?.finished.passphrase).toEqual(worked.recovery);
    expect(end?.hadUnlockers).toBe(false);
  });

  test("leaves the file alone when it holds other keys, or cannot be read", async () => {
    const worked = await rotating();
    const { retiring: _retired, ...without } = worked;
    const other = await rotating();
    for (const record of [without, other]) {
      expect(rotationEnd({ kind: "found", record }, worked, NOW)).toBe(null);
    }
    expect(rotationEnd({ kind: "missing" }, worked, NOW)).toBe(null);
    expect(rotationEnd({ kind: "unreadable" }, worked, NOW)).toBe(null);
  });
});
