import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";

import { type VaultAuditEvent } from "@/infrastructure/vault-audit";
import { CHALLENGE_MS, createVaultChallenges } from "@/infrastructure/vault-challenges";
import { newDataKey } from "@/infrastructure/vault-crypto";
import {
  openFromDevice,
  sealForDevice,
  type Sealed,
} from "@/infrastructure/vault-device-channel";
import {
  MAX_UNLOCKERS,
  parseVaultRecord,
  serializeVaultRecord,
  type VaultRead,
  type VaultRecord,
} from "@/infrastructure/vault-file";
import { createVaultSessions } from "@/infrastructure/vault-session";
import { syntheticPasskey } from "@/tests/support/synthetic-passkey";
import { TEST_KDF_COST } from "@/tests/support/vault-kdf-cost";

import {
  addDevice,
  addPasskey,
  beginAddUnlocker,
  beginDeviceUnlock,
  beginPasskeyUnlock,
  cleanName,
  listUnlockers,
  passkeyState,
  removeUnlocker,
  TYPE_AGAIN_MS,
  TYPED_WITHIN_MS,
  typeFirst,
  type UnlockerDeps,
  unlockWithDevice,
  unlockWithPasskey,
} from "./unlocker-service";
import {
  openRecord,
  recoverVault,
  sealRecord,
  setUpVault,
  unlockVault,
} from "./vault-service";

const ACTOR = "actor-synthetic";
const PASSPHRASE = "synthetic passphrase one";
const ORIGIN = "http://localhost:3000";
const IDLE = 15 * 60_000;
const PORT = 3000;

const harness = (options: Readonly<{ auditFails?: VaultAuditEvent }> = {}) => {
  let at = 1_000_000;
  let stored: string | null = null;
  let tokens = 0;
  let booted = 0;
  let diskFull = false;
  let replace: Readonly<{ at: VaultAuditEvent; by: VaultRecord }> | null = null;
  const rows: string[] = [];
  const sessions = createVaultSessions(() => at);
  const record = (): VaultRecord => {
    const parsed = stored === null ? null : parseVaultRecord(stored);
    if (parsed === null) throw new Error("nothing stored");
    return parsed;
  };
  const write = (next: VaultRecord) => {
    stored = serializeVaultRecord(next);
  };
  const deps: UnlockerDeps = {
    read: async (): Promise<VaultRead> =>
      stored === null ? { kind: "missing" } : { kind: "found", record: record() },
    write: async (_actor, next, seen) => {
      if (diskFull) throw new Error("disk full");
      // Both as read from the file, like the real one.
      const now = stored === null ? null : serializeVaultRecord(record());
      const expected = seen === null ? null : serializeVaultRecord(seen);
      if (expected !== now) throw new Error("changed");
      write(next);
    },
    sessions,
    audit: async (_actor, event, failures = 0) => {
      if (event === options.auditFails) throw new Error("audit down");
      if (event === replace?.at) write(replace.by);
      rows.push(`${event} ${failures}`);
    },
    now: () => new Date(at),
    argon2: true,
    kdfCost: TEST_KDF_COST,
    newToken: () => `token-${++tokens}`,
    challenges: createVaultChallenges(() => at),
    idleMs: IDLE,
    port: PORT,
    bootedAt: () => new Date(booted),
  };
  return {
    deps,
    sessions,
    rows,
    record,
    write,
    advance: (ms: number) => {
      at += ms;
    },
    /** Another process writes the key file while this one is at `at`. */
    replaceAt: (at: VaultAuditEvent, by: VaultRecord) => {
      replace = { at, by };
    },
    fillDisk: () => {
      diskFull = true;
    },
    restart: () => {
      sessions.lock(ACTOR);
      at += 1_000;
      booted = at;
      at += 1_000;
    },
  };
};

type Harness = ReturnType<typeof harness>;

const setUp = async (options: Parameters<typeof harness>[0] = {}) => {
  const h = harness(options);
  const made = await setUpVault(h.deps, ACTOR, PASSPHRASE);
  if (made.kind !== "opened") throw new Error("setup refused");
  return { h, recoveryCode: made.recoveryCode };
};

const begin = async (h: Harness, kind: "passkey" | "device") => {
  const ready = await beginAddUnlocker(h.deps, ACTOR, kind, null);
  if (ready.kind !== "ready") throw new Error(`begin refused: ${ready.message}`);
  return ready;
};

const withPasskey = async (h: Harness, name = "This Mac") => {
  const passkey = syntheticPasskey();
  const ready = await begin(h, "passkey");
  const input = { name, ...passkey.create(ready.challenge, ready.prfInput ?? "") };
  const added = await addPasskey(h.deps, ACTOR, input, ORIGIN);
  if (added.kind !== "added") throw new Error(`add refused: ${added.message}`);
  return { passkey, id: added.unlocker.id };
};

const ask = async (h: Harness) => {
  const asked = await beginPasskeyUnlock(h.deps, ACTOR);
  if (asked.kind !== "ask") throw new Error(`ask refused: ${asked.message}`);
  return asked;
};

const keyText = (h: Harness): string | null =>
  h.sessions.keysOf(ACTOR, IDLE)?.dataKey.export().toString("hex") ?? null;

describe("unlocking with a passkey", () => {
  test("opens the same data key, and the passphrase still works", async () => {
    const { h } = await setUp();
    const before = keyText(h);
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    expect(asked.credentialIds).toEqual([passkey.credentialId]);
    const result = await unlockWithPasskey(
      h.deps,
      ACTOR,
      passkey.get(asked.challenge, asked.prfInput),
      ORIGIN,
    );
    expect(result).toEqual({ kind: "opened", token: "token-2" });
    expect(keyText(h)).toBe(before);
    h.sessions.lock(ACTOR);
    expect((await unlockVault(h.deps, ACTOR, PASSPHRASE)).kind).toBe("opened");
    expect(keyText(h)).toBe(before);
    expect(h.rows).toEqual(["setup 0", "passkeyAdded 0", "unlockPasskey 0", "unlock 0"]);
  });

  test("after a restart of the computer the passphrase comes first, then the finger works again", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    const early = await ask(h);
    h.restart();
    expect(await passkeyState(h.deps, ACTOR)).toBe("restarted");
    const refusal = { status: 401, code: "restarted" };
    expect(await beginPasskeyUnlock(h.deps, ACTOR)).toMatchObject(refusal);
    // A challenge given out before does not get around it, and nothing is counted.
    const answer = passkey.get(early.challenge, early.prfInput);
    expect(await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).toMatchObject(refusal);
    expect(h.rows).not.toContain("unlockPasskeyRefused 1");
    expect((await unlockVault(h.deps, ACTOR, PASSPHRASE)).kind).toBe("opened");
    h.sessions.lock(ACTOR);
    expect(await passkeyState(h.deps, ACTOR)).toBe("ready");
    expect((await ask(h)).kind).toBe("ask");
  });

  test("every 14 days the passphrase is asked for; opening with a finger does not put it off", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    h.advance(TYPE_AGAIN_MS - 60_000);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    expect((await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).kind).toBe("opened");
    h.sessions.lock(ACTOR);
    h.advance(60_000);
    expect(await beginPasskeyUnlock(h.deps, ACTOR)).toMatchObject({
      status: 401,
      code: "two-weeks",
    });
  });

  test("no noted time, or one still to come, asks for the passphrase", async () => {
    const { h } = await setUp();
    await withPasskey(h);
    const record = h.record();
    const when = (passphraseTypedAt: string | undefined) =>
      typeFirst({ ...record, passphraseTypedAt }, new Date(5_000), new Date(0));
    expect(when(undefined)).toBe("two-weeks");
    expect(when(new Date(6_000).toISOString())).toBe("two-weeks");
    expect(when(new Date(4_000).toISOString())).toBe(null);
    // Nothing is noted for someone without an unlocker.
    expect((await setUp()).h.record().passphraseTypedAt).toBeUndefined();
  });

  test("a wrong PRF output opens nothing, is counted, and slows the next finger only", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    const wrong = { ...answer, prf: randomBytes(32).toString("base64url") };
    expect(await unlockWithPasskey(h.deps, ACTOR, wrong, ORIGIN)).toMatchObject({
      status: 401,
      code: "not-opened",
    });
    expect(h.sessions.isOpen(ACTOR, IDLE)).toBe(false);
    expect(h.rows.at(-1)).toBe("unlockPasskeyRefused 1");
    expect(await beginPasskeyUnlock(h.deps, ACTOR)).toMatchObject({ status: 429 });
    // A broken entry never makes the person wait for their own passphrase.
    expect((await unlockVault(h.deps, ACTOR, PASSPHRASE)).kind).toBe("opened");
  });

  test("another passkey's signature with the right PRF output opens nothing", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    const forged = {
      ...syntheticPasskey().get(asked.challenge, asked.prfInput),
      credentialId: passkey.credentialId,
      prf: passkey.prf(asked.prfInput),
    };
    expect(await unlockWithPasskey(h.deps, ACTOR, forged, ORIGIN)).toMatchObject({
      code: "not-opened",
    });
  });

  test("an answer works once, within two minutes, and for this address only", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    expect((await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).kind).toBe("opened");
    h.sessions.lock(ACTOR);
    const again = await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN);
    expect(again).toMatchObject({ status: 400, code: "expired" });

    const late = await ask(h);
    h.advance(CHALLENGE_MS);
    const lateAnswer = passkey.get(late.challenge, late.prfInput);
    expect(await unlockWithPasskey(h.deps, ACTOR, lateAnswer, ORIGIN)).toMatchObject({
      code: "expired",
    });

    const other = await ask(h);
    const elsewhere = passkey.get(other.challenge, other.prfInput, {
      origin: "http://localhost:3001",
    });
    expect(await unlockWithPasskey(h.deps, ACTOR, elsewhere, ORIGIN)).toMatchObject({
      code: "expired",
    });
    expect(h.sessions.isOpen(ACTOR, IDLE)).toBe(false);
  });

  test("an unlock that cannot be recorded does not open", async () => {
    const { h } = await setUp({ auditFails: "unlockPasskey" });
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    expect(await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).toMatchObject({
      status: 503,
    });
    expect(h.sessions.isOpen(ACTOR, IDLE)).toBe(false);
  });

  test("another person's entry does not open this person's vault", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    const asked = await beginPasskeyUnlock(h.deps, "actor-other");
    if (asked.kind !== "ask") throw new Error("not asked");
    const answer = passkey.get(asked.challenge, asked.prfInput);
    expect(await unlockWithPasskey(h.deps, "actor-other", answer, ORIGIN)).toMatchObject({
      code: "not-opened",
    });
  });
});

describe("adding and removing", () => {
  test("needs the passphrase typed within five minutes", async () => {
    const { h } = await setUp();
    h.advance(TYPED_WITHIN_MS);
    expect(await beginAddUnlocker(h.deps, ACTOR, "passkey", null)).toMatchObject({
      status: 401,
      code: "passphrase-needed",
    });
    expect(
      await beginAddUnlocker(h.deps, ACTOR, "passkey", "not the passphrase"),
    ).toMatchObject({ status: 401, code: "wrong-passphrase" });
    expect(h.rows.at(-1)).toBe("unlockRefused 1");
    h.advance(1_000);
    expect((await beginAddUnlocker(h.deps, ACTOR, "passkey", PASSPHRASE)).kind).toBe(
      "ready",
    );
  });

  test("a vault opened with a fingerprint cannot add another without the passphrase", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    await unlockWithPasskey(
      h.deps,
      ACTOR,
      passkey.get(asked.challenge, asked.prfInput),
      ORIGIN,
    );
    expect(await beginAddUnlocker(h.deps, ACTOR, "passkey", null)).toMatchObject({
      code: "passphrase-needed",
    });
  });

  test("locked and opened by a finger in between: the older permission to add is gone", async () => {
    const { h } = await setUp();
    const { passkey } = await withPasskey(h);
    const ready = await begin(h, "passkey");
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN);
    const made = syntheticPasskey().create(ready.challenge, ready.prfInput ?? "");
    expect(
      await addPasskey(h.deps, ACTOR, { name: "Mac", ...made }, ORIGIN),
    ).toMatchObject({ status: 401, code: "passphrase-needed" });
    expect(h.record().unlockers).toHaveLength(1);
  });

  test("nothing is saved once the vault has locked, or when the row cannot be written", async () => {
    const { h } = await setUp();
    const passkey = syntheticPasskey();
    const ready = await begin(h, "passkey");
    const input = {
      name: "Mac",
      ...passkey.create(ready.challenge, ready.prfInput ?? ""),
    };
    h.sessions.lock(ACTOR);
    expect(await addPasskey(h.deps, ACTOR, input, ORIGIN)).toMatchObject({
      status: 423,
      code: "locked",
    });
    const failing = (await setUp({ auditFails: "passkeyAdded" })).h;
    const second = await begin(failing, "passkey");
    const created = passkey.create(second.challenge, second.prfInput ?? "");
    expect(
      await addPasskey(failing.deps, ACTOR, { name: "Mac", ...created }, ORIGIN),
    ).toMatchObject({ status: 503 });
    expect(h.record().unlockers ?? []).toEqual([]);
    expect(failing.record().unlockers ?? []).toEqual([]);
  });

  test("a key file rotated meanwhile stays: no unlock, adding or removing puts the old one back", async () => {
    const steps = {
      unlock: async (h: Harness) => unlockVault(h.deps, ACTOR, PASSPHRASE),
      passkeyAdded: async (h: Harness) => {
        const ready = await begin(h, "passkey");
        const made = syntheticPasskey().create(ready.challenge, ready.prfInput ?? "");
        return addPasskey(h.deps, ACTOR, { name: "Mac", ...made }, ORIGIN);
      },
      passkeyRemoved: async (h: Harness, id: string) => removeUnlocker(h.deps, ACTOR, id),
    };
    const outcomes = {
      unlock: "opened",
      passkeyAdded: "refused",
      passkeyRemoved: "refused",
    } as const;
    for (const at of ["unlock", "passkeyAdded", "passkeyRemoved"] as const) {
      const { h } = await setUp();
      const { id } = await withPasskey(h);
      const rotated = { ...h.record(), keyId: "bbbbbbbbbbbbbbbb" };
      h.replaceAt(at, rotated);
      expect((await steps[at](h, id)).kind).toBe(outcomes[at]);
      expect(h.record()).toEqual(rotated);
    }
  });

  test("a change that cannot be saved is followed by the opposite row", async () => {
    const { h } = await setUp();
    const { id } = await withPasskey(h);
    const ready = await begin(h, "passkey");
    const made = syntheticPasskey().create(ready.challenge, ready.prfInput ?? "");
    h.fillDisk();
    const add = await addPasskey(h.deps, ACTOR, { name: "Mac", ...made }, ORIGIN);
    expect(add).toMatchObject({ status: 503 });
    expect(h.rows.slice(-2)).toEqual(["passkeyAdded 0", "passkeyRemoved 0"]);
    expect(await removeUnlocker(h.deps, ACTOR, id)).toMatchObject({ status: 503 });
    expect(h.rows.slice(-2)).toEqual(["passkeyRemoved 0", "passkeyAdded 0"]);
    expect(h.record().unlockers).toHaveLength(1);
  });

  test("the file holds no PRF output, and the passphrase entries stay byte for byte", async () => {
    const { h } = await setUp();
    const { passphrase, recovery } = h.record();
    const { passkey } = await withPasskey(h);
    const saved = h.record();
    expect(saved.passphrase).toEqual(passphrase);
    expect(saved.recovery).toEqual(recovery);
    const [entry] = saved.unlockers ?? [];
    if (entry?.kind !== "passkey") throw new Error("no passkey saved");
    expect(serializeVaultRecord(saved)).not.toContain(passkey.prf(entry.prfInput));
  });

  test("several, each by name; removing one leaves the others", async () => {
    const { h } = await setUp();
    const first = await withPasskey(h, "Safari");
    const second = await withPasskey(h, "Chrome");
    expect(await listUnlockers(h.deps, ACTOR)).toMatchObject([
      { kind: "passkey", name: "Safari" },
      { kind: "passkey", name: "Chrome" },
    ]);
    expect(await removeUnlocker(h.deps, ACTOR, first.id)).toEqual({ kind: "removed" });
    expect(h.rows.at(-1)).toBe("passkeyRemoved 0");
    h.sessions.lock(ACTOR);
    const gone = await ask(h);
    expect(gone.credentialIds).toEqual([second.passkey.credentialId]);
    const old = first.passkey.get(gone.challenge, gone.prfInput);
    expect(await unlockWithPasskey(h.deps, ACTOR, old, ORIGIN)).toMatchObject({
      code: "not-opened",
    });
    h.advance(1_000);
    const asked = await ask(h);
    const answer = second.passkey.get(asked.challenge, asked.prfInput);
    expect((await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).kind).toBe("opened");
    expect(await removeUnlocker(h.deps, ACTOR, second.id)).toEqual({ kind: "removed" });
    expect(h.record().unlockers).toBeUndefined();
    expect(h.record().passphraseTypedAt).toBeUndefined();
    expect(await beginPasskeyUnlock(h.deps, ACTOR)).toMatchObject({ code: "none" });
  });

  test("no more than the limit", async () => {
    const { h } = await setUp();
    for (let count = 0; count < MAX_UNLOCKERS; count += 1) await withPasskey(h);
    expect(await beginAddUnlocker(h.deps, ACTOR, "device", null)).toMatchObject({
      status: 409,
      code: "too-many",
    });
  });

  test("the recovery code opens the vault and removes every entry", async () => {
    const { h, recoveryCode } = await setUp();
    await withPasskey(h);
    h.sessions.lock(ACTOR);
    const recovered = await recoverVault(
      h.deps,
      ACTOR,
      recoveryCode,
      "synthetic passphrase two",
    );
    expect(recovered.kind).toBe("opened");
    expect(h.record().unlockers).toBeUndefined();
  });

  test("a key change leaves no entry behind, and one added while it waits holds both keys", async () => {
    const { h } = await setUp();
    const opened = await openRecord(ACTOR, h.record(), PASSPHRASE, "passphrase");
    if (opened === null) throw new Error("not opened");
    await withPasskey(h);
    const code = (await setUp()).recoveryCode;
    const rotated = await sealRecord({
      actorId: ACTOR,
      keyId: "fedcba9876543210",
      dek: newDataKey(),
      passphrase: PASSPHRASE,
      recoveryCode: code,
      createdAt: h.record().createdAt,
      now: new Date(0),
      argon2: true,
      kdfCost: TEST_KDF_COST,
      retiring: [opened.active],
    });
    expect(rotated.unlockers).toBeUndefined();
    h.write(rotated);
    h.sessions.lock(ACTOR);
    await unlockVault(h.deps, ACTOR, PASSPHRASE);
    const { passkey } = await withPasskey(h);
    h.sessions.lock(ACTOR);
    const asked = await ask(h);
    const answer = passkey.get(asked.challenge, asked.prfInput);
    expect((await unlockWithPasskey(h.deps, ACTOR, answer, ORIGIN)).kind).toBe("opened");
    expect(h.sessions.keysOf(ACTOR, IDLE)?.retiring).toHaveLength(1);
  });

  test("a damaged entry is left out; the passphrase still opens", async () => {
    const { h } = await setUp();
    await withPasskey(h);
    const raw = JSON.parse(serializeVaultRecord(h.record())) as Record<string, unknown>;
    for (const unlockers of [[{ kind: "passkey" }, 7], "broken", null]) {
      const parsed = parseVaultRecord(JSON.stringify({ ...raw, unlockers }));
      expect(parsed).not.toBe(null);
      expect(parsed?.unlockers ?? []).toEqual([]);
      if (parsed === null) return;
      expect(await openRecord(ACTOR, parsed, PASSPHRASE, "passphrase")).not.toBe(null);
    }
  });

  test("names: one line, no control characters, never empty", () => {
    expect(cleanName("  This\n\tMac\u0000 ")).toBe("This Mac");
    expect(cleanName(" \u200b ")).toBe(null);
    expect([...(cleanName("a".repeat(200)) ?? "")]).toHaveLength(30);
  });
});

describe("unlocking from an app on this computer", () => {
  const SECRET = randomBytes(32);

  const withDevice = async (h: Harness) => {
    const ready = await begin(h, "device");
    const added = await addDevice(h.deps, ACTOR, {
      name: "TwinLLM for Mac",
      challenge: ready.challenge,
      secret: SECRET.toString("base64url"),
    });
    if (added.kind !== "added") throw new Error(`add refused: ${added.message}`);
    return { id: added.unlocker.id, channelKey: added.channelKey };
  };

  const askDevice = async (h: Harness, id: string) => {
    const asked = await beginDeviceUnlock(h.deps, ACTOR, id);
    if (asked.kind !== "ask") throw new Error(`ask refused: ${asked.message}`);
    return asked.challenge;
  };

  const unlock = (h: Harness, id: string, challenge: string, sealed: Sealed) =>
    unlockWithDevice(h.deps, ACTOR, { id, challenge, sealed });

  test("the secret goes in sealed, and the token comes back sealed", async () => {
    const { h } = await setUp();
    const { id, channelKey } = await withDevice(h);
    h.sessions.lock(ACTOR);
    const challenge = await askDevice(h, id);
    const context = { id, challenge, port: PORT };
    const sealed = sealForDevice(channelKey, context, "to-server", SECRET);
    const result = await unlock(h, id, challenge, sealed);
    if (result.kind !== "sealed") throw new Error(result.message);
    const token = openFromDevice(channelKey, context, "to-app", result.sealed);
    expect(h.sessions.holds(ACTOR, token?.toString("utf8") ?? null, IDLE)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("token-");
    expect(h.rows.slice(-2)).toEqual(["deviceAdded 0", "unlockDevice 0"]);
    // Sent a second time, it opens nothing.
    h.sessions.lock(ACTOR);
    expect(await unlock(h, id, challenge, sealed)).toMatchObject({ code: "expired" });
  });

  test("a request meant for another port, or sealed by someone else, opens nothing", async () => {
    const { h } = await setUp();
    const { id, channelKey } = await withDevice(h);
    h.sessions.lock(ACTOR);
    const first = await askDevice(h, id);
    const otherPort = { id, challenge: first, port: 3001 };
    const relayed = sealForDevice(channelKey, otherPort, "to-server", SECRET);
    expect(await unlock(h, id, first, relayed)).toMatchObject({ code: "not-opened" });
    expect(h.rows.at(-1)).toBe("unlockDeviceRefused 1");
    h.advance(1_000);
    const second = await askDevice(h, id);
    const context = { id, challenge: second, port: PORT };
    const strange = sealForDevice(
      SECRET.toString("base64url"),
      context,
      "to-server",
      SECRET,
    );
    expect(await unlock(h, id, second, strange)).toMatchObject({ code: "not-opened" });
    expect(h.sessions.isOpen(ACTOR, IDLE)).toBe(false);
  });

  test("after a restart the app is told so, before and after its finger", async () => {
    const { h } = await setUp();
    const { id, channelKey } = await withDevice(h);
    const challenge = await askDevice(h, id);
    h.restart();
    const refusal = { status: 401, code: "restarted" };
    expect(await beginDeviceUnlock(h.deps, ACTOR, id)).toMatchObject(refusal);
    const context = { id, challenge, port: PORT };
    const sealed = sealForDevice(channelKey, context, "to-server", SECRET);
    expect(await unlock(h, id, challenge, sealed)).toMatchObject(refusal);
  });

  test("rubbish from a program slows neither the passphrase nor the finger", async () => {
    const { h } = await setUp();
    await withPasskey(h);
    const { id } = await withDevice(h);
    h.sessions.lock(ACTOR);
    const challenge = await askDevice(h, id);
    const rubbish = { iv: "AAAA", data: "AAAA" };
    expect(await unlock(h, id, challenge, rubbish)).toMatchObject({ code: "not-opened" });
    expect(await beginDeviceUnlock(h.deps, ACTOR, id)).toMatchObject({ status: 429 });
    expect((await ask(h)).kind).toBe("ask");
    expect((await unlockVault(h.deps, ACTOR, PASSPHRASE)).kind).toBe("opened");
  });

  test("a passkey entry is not an app, and a removed app is gone", async () => {
    const { h } = await setUp();
    const passkey = await withPasskey(h);
    const { id } = await withDevice(h);
    expect(await beginDeviceUnlock(h.deps, ACTOR, passkey.id)).toMatchObject({
      code: "none",
    });
    await removeUnlocker(h.deps, ACTOR, id);
    expect(h.rows.at(-1)).toBe("deviceRemoved 0");
    expect(await beginDeviceUnlock(h.deps, ACTOR, id)).toMatchObject({ code: "none" });
  });
});
